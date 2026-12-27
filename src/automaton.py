import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def states(gray):
    h, w = gray.shape
    circles = cv.HoughCircles(
        cv.GaussianBlur(gray, (5, 5), 1.1),
        cv.HOUGH_GRADIENT,
        1.2,
        28,
        param1=65,
        param2=37,
        minRadius=16,
        maxRadius=min(95, h // 4),
    )
    if circles is None or len(circles[0]) > 60:
        return []
    result = []
    for x, y, r in np.rint(circles[0]).astype(int).tolist():
        polar = cv.warpPolar(
            255 - gray, (r + 16, 180), (x, y), r + 16, cv.WARP_FILL_OUTLIERS
        )
        ink = polar > 55
        coverage = np.max(ink[:, r - 5 : r + 6], axis=1).mean()
        if coverage < 0.83:
            continue
        # Two separated radial crossings on a majority of rays indicate a final state.
        region = ink[:, int(0.72 * r) :]
        starts = region & ~np.pad(region[:, :-1], ((0, 0), (1, 0)))
        double = (starts.sum(axis=1) >= 2).mean() > 0.48
        radius = int(np.median((np.arange(r + 16) * ink).max(axis=1)))
        result.append((x, y, radius, double))
    return sorted(result)


def normalize(mask):
    x, y, w, h = cv.boundingRect(mask)
    if not h:
        return np.zeros((32, 24))
    return (
        cv.resize(
            mask[y : y + h, x : x + w], (24, 32), interpolation=cv.INTER_AREA
        ).astype(float)
        / 255
    )


def templates(chars):
    for name in ["times.ttf", "arial.ttf", "cour.ttf"]:
        font = ImageFont.truetype(name, 48)
        for char in chars:
            canvas = Image.new("L", (80, 80))
            ImageDraw.Draw(canvas).text((8, 0), char, font=font, fill=255)
            yield char, normalize(np.asarray(canvas))


def read(mask, alphabet):
    glyph = normalize(mask)
    return min(
        [(round(float(np.mean((glyph - ref) ** 2)), 3), ch) for ch, ref in alphabet]
    )


def scan(gray):
    nodes = states(gray)
    if not 2 <= len(nodes) <= 20:
        return
    alphabet = list(templates("0123456789XYZ"))
    binary = cv.threshold(gray, 185, 255, cv.THRESH_BINARY_INV)[1]
    names = []
    finals = []
    for x, y, r, final in nodes:
        s = int(0.51 * r)
        if x < s or y < s or x + s > gray.shape[1] or y + s > gray.shape[0]:
            return
        err, name = read(binary[y - s : y + s, x - s : x + s], alphabet)
        if err > 0.4 or name in names:
            return
        names.append(name)
        if final:
            finals.append(name)
        cv.circle(binary, (x, y), r + 3, 0, -1)
    radius = np.median([n[2] for n in nodes])
    binary = cv.morphologyEx(binary, cv.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    count, comp, stats, centers = cv.connectedComponentsWithStats(binary)
    dist = cv.distanceTransform(binary, cv.DIST_L2, 5)
    if count > 400 or not finals:
        return
    glyphs = []
    chars = list(templates("ab"))
    merged = cv.morphologyEx(binary, cv.MORPH_CLOSE, np.ones((3, 4), np.uint8))
    for x, y, w, h, _ in cv.connectedComponentsWithStats(merged)[2][1:]:
        if 0.27 * radius < h < 0.85 * radius and 0.18 * radius < w < 0.8 * radius:
            error, label = read(merged[y : y + h, x : x + w], chars)
            if error < 0.30:
                glyphs.append((x + w / 2, y + h / 2, label))
    initial = None
    edges = []
    for i, (x, y, w, h, area) in enumerate(stats[1:], 1):
        if max(w, h) < radius:
            continue
        ys, xs = np.where(comp == i)
        weights = dist[ys, xs]
        if weights.max() < 0.08 * radius:
            return
        # The thickest part of an isolated transition is its arrowhead.
        near = weights > weights.max() * 0.72
        tx, ty = xs[near].mean(), ys[near].mean()
        target = min(
            range(len(nodes)),
            key=lambda k: np.hypot(tx - nodes[k][0], ty - nodes[k][1]) - nodes[k][2],
        )
        if (
            np.hypot(tx - nodes[target][0], ty - nodes[target][1]) - nodes[target][2]
            > 0.8 * radius
        ):
            return
        touches = []
        for k, (cx, cy, r, _) in enumerate(nodes):
            if np.min(np.hypot(xs - cx, ys - cy)) <= r + radius * 0.34:
                touches.append(k)
        if target not in touches or len(touches) > 2:
            return
        others = [k for k in touches if k != target]
        if not others and max(w, h) > radius * 2.3:
            if initial is not None:
                return
            initial = names[target]
            continue
        source = others[0] if others else target
        # Centre of the shaft rather than the centre of mass (biased by arrows).
        mid = (
            (abs(xs - x - w / 2) < w * 0.1)
            if w > h
            else (abs(ys - y - h / 2) < h * 0.1)
        )
        if not mid.any():
            return
        mx, my = xs[mid].mean(), ys[mid].mean()
        ranked = sorted((np.hypot(mx - a, my - b), a, b, ch) for a, b, ch in glyphs)
        if not ranked or ranked[0][0] > 1.8 * radius:
            return
        _, a, b, label = ranked[0]
        labels = [label]
        for _, u, v, ch in ranked[1:]:
            if (
                abs(a - u) < 1.15 * radius
                and abs(b - v) < 0.45 * radius
                and ch != label
            ):
                labels.append(ch)
                break
        for ch in labels:
            edges.append({"from": names[source], "to": names[target], "label": ch})
    if not initial or not edges:
        return
    return dict(nodes=names, initial=initial, final=finals, edges=edges)


if __name__ == "__main__":
    import sys, base64, io, json

    im = Image.open(
        io.BytesIO(base64.b64decode(sys.stdin.buffer.read(10000000), validate=True))
    )
    if im.width * im.height > 500000 or min(im.size) < 72 or max(im.size) > 1200:
        raise ValueError("invalid image size")
    print(json.dumps(scan(np.asarray(im.convert("L")))))
