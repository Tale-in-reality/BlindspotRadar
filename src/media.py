"""Page rendering, text recovery and native Office table extraction."""
import sys, json, re, io, zipfile
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
engine=None
MAX_IMAGE_SIDE=100000
MAX_IMAGE_PIXELS=40_000_000
MAX_PACKET_PIXELS=80_000_000

def validate_image(file, expected):
    from PIL import Image, ImageFile
    Image.MAX_IMAGE_PIXELS=None
    ImageFile.LOAD_TRUNCATED_IMAGES=False
    formats={"PNG":"png","JPEG":"jpeg","WEBP":"webp"}
    try:
        with Image.open(file) as im:
            fmt=formats.get(im.format)
            if not fmt:
                return dict(ok=False,error="不支持的图片格式")
            if fmt!=expected:
                return dict(ok=False,error="图片实际格式为 %s，与声明的 %s 不符"%(fmt,expected))
            w,h=im.size
            if w<1 or h<1:
                return dict(ok=False,error="图片尺寸无效")
            if w>MAX_IMAGE_SIDE or h>MAX_IMAGE_SIDE:
                return dict(ok=False,error="图片尺寸超过 %d 像素上限"%MAX_IMAGE_SIDE)
            px=w*h
            if px>MAX_IMAGE_PIXELS:
                return dict(ok=False,error="图片像素超过 %d 上限"%MAX_IMAGE_PIXELS)
            im.verify()
        with Image.open(file) as im:
            im.load()
            im.convert("RGB")
        return dict(ok=True,format=fmt,width=w,height=h,pixels=px)
    except Image.UnidentifiedImageError:
        return dict(ok=False,error="无法识别图片数据")
    except Image.DecompressionBombError:
        return dict(ok=False,error="图片尺寸或像素超过上限")
    except (OSError,SyntaxError) as e:
        msg=str(e).lower()
        if "truncated" in msg:
            return dict(ok=False,error="图片数据被截断")
        if "cannot identify" in msg:
            return dict(ok=False,error="无法识别图片数据")
        return dict(ok=False,error="图片解码失败")
    except Exception as e:
        text=str(e)
        if text.startswith("图片"):
            return dict(ok=False,error=text[:120])
        return dict(ok=False,error="图片解码失败")

def validate_manifest(manifest):
    items=json.loads(Path(manifest).read_text("utf-8"))
    out=[]; total=0
    for item in items:
        r=validate_image(item["file"],item.get("type"))
        if r.get("ok"):
            total+=r.get("pixels",0)
            if total>MAX_PACKET_PIXELS:
                r=dict(ok=False,error="采集包图片总像素超过上限")
        out.append(r)
    return out

def ocr(image):
    global engine
    from rapidocr_onnxruntime import RapidOCR
    import numpy as np
    w,h=image.size
    # Keep glyphs legible on tall mobile screenshots; skip duplicate overlap by line centre.
    step=min(1800,max(800,w*2))
    if h/step>100: raise ValueError('截图太长，请拆分')
    if engine is None:
        engine=RapidOCR(intra_op_num_threads=3,inter_op_num_threads=1)
    lines=[]
    for top in range(0,h,step):
        y0=max(0,top-64)
        piece=image.crop((0,y0,w,min(h,top+step+64))).convert('RGB')
        rows,_=engine(np.array(piece)[:,:,::-1].copy())
        for poly,text,score in rows or []:
            x=int(min(pt[0] for pt in poly)); y=y0+int(sum(pt[1] for pt in poly)/4)
            if top<=y<top+step:
                lines.append([x,y,text,round(float(score),3)])
    return lines

def image_page(file):
    from PIL import Image,ImageOps
    im=Image.open(file)
    if im.width*im.height>50000000: raise ValueError('图片超过 5000 万像素')
    return ImageOps.exif_transpose(im).convert('RGB')

def pdf_image(page):
    import pymupdf as pdf
    from PIL import Image
    scale=min(3,2400/max(page.rect.width,page.rect.height))
    pix=page.get_pixmap(matrix=pdf.Matrix(scale,scale),alpha=False,colorspace=pdf.csRGB)
    return Image.frombytes("RGB",(pix.width,pix.height),pix.samples)

def scan(im,loc):
    rows=ocr(im)
    return dict(loc=loc,text='\n'.join(row[2] for row in rows),boxes=rows,ocr=True,
                uncertain=sum(row[3]<.84 for row in rows),width=im.width,height=im.height)

def office(file,ext,folder):
    from xml.etree import ElementTree as ET
    with zipfile.ZipFile(file) as z:
        if sum(i.file_size for i in z.infolist())>300000000:raise ValueError('解压超限')
        names=sorted((k for k in z.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml|word/document\.xml',k)),key=lambda n:int(re.search(r'\d+',n)[0]) if ext=='pptx' else 1)
        tables=[]; media=[]
        for i,n in enumerate(names,1):
            tree=ET.fromstring(z.read(n))
            for table in tree.findall('.//{*}tbl'):
                grid=[[''.join(t.text or '' for t in cell.findall('.//{*}t')) for cell in tr.findall('./{*}tc')] for tr in table.findall('./{*}tr')]
                if grid:tables.append(dict(page=i,grid=grid))
        for n in z.namelist():
            if re.fullmatch(r'(?:word|ppt)/media/[^/]+\.(?:png|jpeg|jpg|webp)',n,re.I):
                dest=folder/('image'+str(len(media))+Path(n).suffix.lower())
                dest.write_bytes(z.read(n));media.append(dest.name)
        return dict(tables=tables,media=media,slideCount=len(names))

def run(file,ext,mode,folder,idx=1):
    if mode=='office':return office(file,ext,folder)
    if mode=='unzip':
        items=[]
        with zipfile.ZipFile(file) as z:
            if len(z.infolist())>2000 or sum(i.file_size for i in z.infolist())>300000000:raise ValueError('压缩包超过 2000 项或解压超过 300 MB')
            for i in z.infolist():
                if i.is_dir():continue
                name=i.filename
                if not i.flag_bits&2048:
                    try:name=name.encode('cp437').decode('gb18030')
                    except UnicodeError:pass
                if i.file_size>50000000:raise ValueError('包含超过 50 MB 的文件')
                # Never extract using archive paths.
                (folder/str(len(items))).write_bytes(z.read(i));items.append(name)
        return items
    if ext!='pdf':
        im=image_page(file)
        if mode=='render':
            im.save(folder/'1.png');return {}
        return dict(results=[scan(im,'图片 1')],warnings=[],count=1)
    import pymupdf as pdf
    with pdf.open(file,filetype='pdf') as doc:
        if doc.needs_pass or len(doc)>1200:raise ValueError('文档加密或页数超限')
        if mode=='render':
            pdf_image(doc[idx-1]).save(folder/f'{idx}.png')
            return dict(count=len(doc))
        if mode=='tables':
            return [t.extract() for t in doc[idx-1].find_tables().tables]
        if mode=='rescan':return scan(pdf_image(doc[idx-1]),f'第 {idx} 页')
        results=[];warnings=[]
        for i,page in enumerate(doc,1):
            loc=f'第 {i} 页'
            try:
                text=page.get_text(sort=True).strip()
                if len(text)<12 or text.count('\ufffd')>len(text)*.05:
                    row=scan(pdf_image(page),loc)
                    if not row['text']:row['text']=text
                else:row=dict(loc=loc,text=text)
                if not row['text']:warnings.append(loc+' 无可读文字，请看原图')
                results.append(row)
            except Exception as e:
                warnings.append(loc+' 解析失败 '+str(e)[:100])
                results.append(dict(loc=loc,text=''))
        return dict(results=results,warnings=warnings,count=len(doc))

if __name__=='__main__':
    f,ext,m,d,*rest=sys.argv[1:]
    if m=='validate':
        print(json.dumps(validate_manifest(Path(f)),ensure_ascii=False))
        sys.exit(0)
    print(json.dumps(run(Path(f),ext,m,Path(d),int(rest[0]) if rest else 1),ensure_ascii=False))

