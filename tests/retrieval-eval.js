// Offline checks only. Report counts and case numbers, never course text.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {isolation} from "../src/papers.js";
import {source} from "../src/reader.js";
import {searchCourse} from "../src/retrieval.js";

const compact = s=>s.normalize("NFKC").toLowerCase().replace(/\s/g,"");

export function evaluateRetrieval(c, cases) {
  if (!Array.isArray(cases) || !cases.length) throw Error("需要预先标注的查询");
  const blocked=isolation(c.files);
  const used=new Set();
  for (const [i,item] of cases.entries()){
    const fail=()=>{throw Error("第 "+(i+1)+" 条查询、目标页或证据标注无效");};
    if (!Array.isArray(item)) fail();
    const [id,query,...terms]=item;
    const page=c.pages[id];
    if (!Number.isInteger(id) || !page || page.id!==id || !source(c,page,blocked) ||
        typeof query!=="string" || compact(query).length<2 || query.length>160 ||
        used.has(compact(query)) || !terms.length ||
        terms.some(t=>typeof t!=="string" || !compact(t) || !compact(page.text).includes(compact(t)))) fail();
    used.add(compact(query));
  }
  // Disable the shared in-process cache across fixtures with reused IDs.
  const course={...c,id:undefined};
  const report={total:cases.length,first:0,top5:0,covered:0,misses:[],partial:[],truncated:0};
  for (const [i,[id,query,...terms]] of cases.entries()){
    const {hits,truncated}=searchCourse(course,query,blocked);
    if(truncated)report.truncated++;
    const top=hits.slice(0,5);
    if(top[0]?.id===id)report.first++;
    const matches=top.filter(x=>x.id===id);
    if(!matches.length){report.misses.push(i+1);continue;}
    report.top5++;
    if(terms.every(t=>matches.some(hit=>compact(hit.quote).includes(compact(t)))))report.covered++;
    else report.partial.push(i+1);
  }
  return report;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [file,labels,index]=process.argv.slice(2);
  if (!file || !labels) throw Error("参数为课程快照 JSON、标注 JSON 和可选课程序号（从 0 开始）");
  const load=path=>JSON.parse(readFileSync(path,"utf8"));
  const cases=load(labels);
  console.log(JSON.stringify(evaluateRetrieval(load(file),index===undefined?cases:cases[index])));
}
