import sys,base64,io,json
from PIL import Image
from media import ocr
im=Image.open(io.BytesIO(base64.b64decode(sys.stdin.buffer.read(11000000),validate=True)))
if im.width*im.height>25000000:raise ValueError("图片过大")
rows=ocr(im)
# Row and column boundaries come from long connected rulings, not spaces in OCR text.
import cv2
import numpy as np
def boundaries(axis):
    binary=cv2.threshold(np.array(im.convert('L')),0,255,cv2.THRESH_BINARY_INV|cv2.THRESH_OTSU)[1]
    n=binary.shape[axis]
    kernel=(1,max(10,n//6)) if axis==0 else (max(10,n//6),1)
    mask=cv2.morphologyEx(binary,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_RECT,kernel))
    hits=np.where(np.count_nonzero(mask,axis=axis)>n*.28)[0]
    return [int(g.mean()) for g in np.split(hits,np.where(np.diff(hits)>4)[0]+1) if len(g)]
xs,ys=boundaries(0),boundaries(1)
grid=[]
if 2<len(xs)<100 and 2<len(ys)<200:
    grid=[['' for _ in xs[1:]] for _ in ys[1:]]
    for x,y,t,_ in rows:
        col=int(np.searchsorted(xs,x)-1);row=int(np.searchsorted(ys,y)-1)
        if 0<=col<len(xs)-1 and 0<=row<len(ys)-1:grid[row][col]+=t
print(json.dumps({'text':'\n'.join(r[2] for r in rows),'grid':grid,'uncertain':sum(x[3]<.84 for x in rows)},ensure_ascii=False))
