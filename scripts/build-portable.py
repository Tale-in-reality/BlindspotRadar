"""Build Windows x64 portable editions from explicit source/dependency allowlists.
Run: .venv/Scripts/python.exe scripts/build-portable.py [lite|full|all]
No data, credentials, work files, development dependencies, or virtualenv config.
"""
import sys, os, json, shutil, subprocess, hashlib, zipfile, csv, io, re
from pathlib import Path
import importlib.metadata as md

ROOT = Path(__file__).resolve().parent.parent
VERSION = '0.2.0-beta.1'
OUT = ROOT / 'work' / 'portable-release'
NODE = Path(os.environ.get('RADAR_NODE', shutil.which('node') or '')).resolve()
PYBASE = Path(sys.base_prefix)
LIBSITE = ROOT / '.venv' / 'Lib' / 'site-packages'

def copy(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)

def run(args):
    subprocess.run([str(a) for a in args], cwd=ROOT, check=True)

def production(app):
    lock = json.loads((ROOT/'package-lock.json').read_text('utf8'))
    notices=[]
    for name, value in lock['packages'].items():
        if not name or value.get('dev'): continue
        if value.get('os') and 'win32' not in value['os']: continue
        if value.get('cpu') and 'x64' not in value['cpu']: continue
        if not name.startswith('node_modules/') or '..' in Path(name).parts: raise ValueError(name)
        src=ROOT/name
        if not src.is_dir(): raise ValueError('Missing production dependency: '+name)
        shutil.copytree(src, app/name, ignore=shutil.ignore_patterns('node_modules','.git','__pycache__'), dirs_exist_ok=True)
        notices.append({'package': name, 'version': value['version'], 'license': value.get('license'), 'integrity': value.get('integrity')})
    return notices

def python_runtime(app):
    target=app/'.venv'/'Scripts'
    # A real interpreter, not the developer venv's redirector or pyvenv.cfg.
    for name in ['python.exe','python3.dll','python311.dll','vcruntime140.dll','vcruntime140_1.dll','LICENSE.txt']:
        copy(PYBASE/name,target/name)
    for name in ['DLLs','Lib']:
        shutil.copytree(PYBASE/name,target/name,ignore=shutil.ignore_patterns('site-packages','__pycache__','test','tests','idlelib','tkinter','turtledemo','ensurepip'),dirs_exist_ok=True)
    (target/'python311._pth').write_text('Lib\nDLLs\n../Lib/site-packages\n../../src\nimport site\n',encoding='utf8')
    packages=['rapidocr-onnxruntime','onnxruntime','numpy','pillow','opencv-python','pyclipper','shapely','pyyaml','six','tqdm','colorama','flatbuffers','packaging','protobuf']
    notices=[]
    for name in packages:
        dist=md.distribution(name)
        for entry in dist.files or []:
            rel=Path(str(entry))
            if '..' in rel.parts or rel.is_absolute(): continue
            if '__pycache__' in rel.parts or rel.suffix in ['.pyc','.pyo']: continue
            # OCR does not use the optional video codec; don't redistribute it.
            if re.search(r'opencv_videoio_ffmpeg.*\.dll$',str(rel),re.I): continue
            source=LIBSITE/rel
            if source.is_file(): copy(source,app/'.venv'/'Lib'/'site-packages'/rel)
        notices.append({'package':name,'version':dist.version,'license':dist.metadata.get('License-Expression') or dist.metadata.get('License'),'origin':'installed wheel; distribution metadata and licenses included'})
    # Use the runtime already redistributed inside NumPy's wheel, with its notices.
    msvcp=list((LIBSITE/'numpy.libs').glob('msvcp140-*.dll'))
    if not msvcp: raise ValueError('Missing wheel-provided MSVC runtime')
    copy(msvcp[0],target/'msvcp140.dll')
    return notices

def build(edition):
    dest=OUT/f'BlindspotRadar-{VERSION}-windows-x64-{edition}'
    if dest.exists(): shutil.rmtree(dest)
    app=dest/'app';app.mkdir(parents=True)
    tracked=subprocess.check_output(['git','ls-files','-z','src','public'],cwd=ROOT).decode('utf8').split('\0')
    for name in [x for x in tracked if x]+['src/portable-pdf.js']:
        if not re.fullmatch(r'(src|public)/[a-zA-Z0-9_.-]+\.(js|mjs|py|ps1|html|css)',name): raise ValueError(name)
        copy(ROOT/name,app/name)
    copy(ROOT/'package.json',app/'package.json')
    copy(ROOT/'package-lock.json',app/'package-lock.json')
    # Include only our synthetic text example. No real course/teacher materials.
    copy(ROOT/'examples'/'计算机组成原理.txt',app/'examples'/'计算机组成原理.txt')
    npm=production(app)
    copy(NODE,dest/'runtime'/'node.exe')
    copy(NODE.parent/'LICENSE',dest/'runtime'/'NODE-LICENSE.txt')
    copy(ROOT/'scripts'/'portable-launcher.mjs',dest/'portable-launcher.mjs')
    csc=Path(os.environ['WINDIR'])/'Microsoft.NET'/'Framework64'/'v4.0.30319'/'csc.exe'
    run([csc,'/nologo','/target:exe','/platform:x64','/out:'+str(dest/'启动盲点雷达.exe'),ROOT/'scripts'/'PortableLauncher.cs'])
    py=python_runtime(app) if edition=='full' else []
    revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    (dest/'version.json').write_text(json.dumps({'version':VERSION,'edition':edition,'platform':'windows-x64','baseCommit':revision,'workingTreeBuild':True,'node':subprocess.check_output([str(NODE),'--version'],text=True).strip(),'python':sys.version.split()[0] if py else None},ensure_ascii=False,indent=2),encoding='utf8')
    (dest/'第三方许可清单.json').write_text(json.dumps({'node':'runtime/NODE-LICENSE.txt','npm':npm,'python':py,'notices':'原始许可随各依赖安装目录保留。RapidOCR 和 PP-OCR 模型来自 rapidocr-onnxruntime（Apache-2.0）；未包含 PyMuPDF、开发环境、API 密钥和私人课程。','modelSource':'https://github.com/RapidAI/RapidOCR'},ensure_ascii=False,indent=2),encoding='utf8')
    text=f'''盲点雷达 {VERSION} · {'完整版（离线 OCR）' if edition=='full' else '轻量版（文字资料）'}

Windows 10/11 x64；需要系统自带的 .NET Framework 4.x 和默认浏览器。
1. 先把整个 ZIP 解压到有写入权限的普通文件夹，不要在压缩包内启动。
2. 双击“启动盲点雷达.exe”。地址自动打开，只监听本机 127.0.0.1。
3. 无须安装 Node.js、Python、npm，无须管理员权限。关闭启动窗口停止服务。
4. 全部课程、模型设置和学习记录保存在“用户数据”。升级前先关闭程序并备份整个用户数据目录。
   不要覆盖或删除用户数据。升级后把原用户数据放在新版启动程序旁。
5. 基础学习不需要联网或 API Key；AI 为可选功能，发送前会预览并确认。
6. 这是未签名的测试包，不保证 SmartScreen 不提示。请先核对官方 Release 页 SHA256，
   不要关闭系统安全保护。若单位策略禁止，联系测试组织者，不要强行绕过。

格式支持：文字 PDF、TXT、MD、PPT/PPTX、DOC/DOCX。
{'完整版另含 Python 与离线模型，支持图片、扫描 PDF、ZIP 导入与图片选区识别。' if edition=='full' else '轻量版不含 OCR：扫描 PDF、图片、ZIP 及带图片的网页采集包请使用完整版。'}
PDF 分格和自动表格提取暂不可用，请拆页后上传；OCR 结果须人工校对，尤其是公式。
PPT/PPTX 原版页面预览仍可能依赖 Microsoft PowerPoint；无 Office 也可读取文字并学习。
完整版不是“大语言模型离线版”，不包含 Ollama 或聊天模型。AI 不配置也能使用本地教学。

建议试用：先体验示例课，再上传自己的材料、确认范围、带做、独立新题、订正、换题。
请反馈：系统版本、使用版本、复现步骤和脱敏截图；不要公开学习数据库、API Key 或受保护教材。
真人学习效果与独立及格能力尚未验证，408 项旧单测通过不能等同于教学效果达成。
'''
    (dest/'先读我.txt').write_text(text.replace('\n','\r\n'),encoding='utf-8-sig')
    (dest/'启动失败诊断.cmd').write_bytes(('@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0"\r\n"启动盲点雷达.exe"\r\npause\r\n').encode('utf-8'))
    # Path and content inventory; a clean distribution must never have user data.
    manifest=[]
    for p in sorted(dest.rglob('*')):
        if not p.is_file(): continue
        rel=p.relative_to(dest).as_posix()
        if p.name.lower() in ['.env','deepseekapi.txt','pyvenv.cfg'] or p.suffix.lower() in ['.sqlite','.db','.log'] or any(x in ['.git','work','用户数据'] for x in Path(rel).parts) or rel.startswith(('data/','app/data/')): raise ValueError('Forbidden release content: '+rel)
        manifest.append({'path':rel,'size':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
    (dest/'文件校验清单.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
    zpath=Path(str(dest)+'.zip')
    with zipfile.ZipFile(zpath,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for p in dest.rglob('*'):
            if p.is_file():z.write(p,p.relative_to(OUT))
    print(json.dumps({'edition':edition,'archive':str(zpath),'bytes':zpath.stat().st_size,'sha256':hashlib.sha256(zpath.read_bytes()).hexdigest(),'files':len(manifest)},ensure_ascii=False),flush=True)
    return zpath

if __name__=='__main__':
    if sys.platform!='win32' or sys.maxsize<=2**32: raise SystemExit('Build on Windows x64')
    OUT.mkdir(parents=True,exist_ok=True)
    archives=[build(e) for e in (['lite','full'] if len(sys.argv)<2 or sys.argv[1]=='all' else [sys.argv[1]])]
    (OUT/'SHA256SUMS.txt').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in sorted(OUT.glob(f'BlindspotRadar-{VERSION}-windows-x64-*.zip'))),encoding='ascii')
