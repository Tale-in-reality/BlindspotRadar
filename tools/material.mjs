import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs'
import {fileURLToPath,pathToFileURL} from 'node:url'
const [file,pages='1',out='work/extract']=process.argv.slice(2)
if(!file||!fs.statSync(file).isFile())throw Error('node tools/material.mjs "file.pdf" 1,2,5 output')
const base=path.parse(file).name,root=path.resolve(out)
fs.mkdirSync(root,{recursive:true})
const ids=[...new Set(pages.split(',').map(Number))]
if(ids.length>50||!ids.every(n=>Number.isInteger(n)&&n>=1))throw Error('1–50 positive page numbers required')
let task,doc,img
try{
if(/\.pdf$/i.test(file)){
 const dir=pathToFileURL(fileURLToPath(new URL('../node_modules/pdfjs-dist/',import.meta.url))).href
 task=pdf.getDocument({data:new Uint8Array(fs.readFileSync(file)),cMapUrl:dir+'cmaps/',cMapPacked:true,standardFontDataUrl:dir+'standard_fonts/',isEvalSupported:false,verbosity:0})
 doc=await task.promise
 console.log(base,doc.numPages,'pages')
}else if(/\.(jpe?g|png)$/i.test(file))img=await loadImage(file)
else throw Error('PDF / JPG / PNG only')
if(ids.some(i=>i>(doc?.numPages||1)))throw Error('page out of range')
for(const i of ids){
 let page=await doc?.getPage(i),size=page?page.getViewport({scale:1}):img
 const scale=Math.min(3,2400/Math.max(size.width,size.height))
 let canvas=createCanvas(Math.ceil(size.width*scale),Math.ceil(size.height*scale)),ctx=canvas.getContext('2d')
 if(page){await page.render({canvasContext:ctx,viewport:page.getViewport({scale})}).promise;page.cleanup()}
 else ctx.drawImage(img,0,0,canvas.width,canvas.height)
 const stem=path.join(root,base+'-p'+String(i).padStart(3,'0')),png=stem+'.png'
 fs.writeFileSync(png,canvas.toBuffer('image/png'),{flag:'wx'})
 let text=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./recognize.ps1',import.meta.url)),png],{encoding:'utf8',windowsHide:true,timeout:60000}).trim()
 text=text.replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g,'')
 if(text)fs.writeFileSync(stem+'.txt',text,{flag:'wx'})
 console.log(i,text.length,'chars')
}
}finally{if(task)await task.destroy()}

