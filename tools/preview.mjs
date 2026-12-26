import fs from 'node:fs'
import path from 'node:path'
const dir=process.argv[2],out=process.argv[3]
let files=fs.readdirSync(dir).filter(x=>x.endsWith('.png')).sort((a,b)=>Number(b.startsWith('期末'))-Number(a.startsWith('期末')))
if(!files.length)throw Error('缺少 PNG 文件')
let total=0
const data=files.map(n=>{
 const file=path.join(dir,n),txt=file.slice(0,-4)+'.txt'
 total+=fs.statSync(file).size
 if(total>60e6)throw Error('请分批预览，每批至多60MB')
 return {title:n.slice(0,-4),url:'data:image/png;base64,'+fs.readFileSync(file,'base64'),text:fs.existsSync(txt)?fs.readFileSync(txt,'utf8'):''}
})
fs.writeFileSync(out,fs.readFileSync(new URL('./preview.html',import.meta.url),'utf8').replace('/*DATA*/',()=>JSON.stringify(data).replaceAll('<','\\u003c')),{flag:'wx'})

