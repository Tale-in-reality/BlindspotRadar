import test from "node:test";
import assert from "node:assert/strict";
import {local,grade} from "../src/learn.js";
import {detect} from "../src/methods.js";

test("活前缀：不能用普通词法 DFA 或排除项触发",()=>{
  for (const text of ["构造识别活前缀的 DFA","活前缀与 LR(0) 项目集规范族"]) assert.equal(detect(text),"viable");
  for (const text of ["仅介绍活前缀","不考活前缀的 DFA","DFA 识别标识符","活前缀 DFA 除外"]) assert.notEqual(detect(text),"viable");
});
test("从题面独立遍历有标号的边，区分合法路径与首次缺边",()=>{
 const l=local({text:"构造识别活前缀的 DFA"});
 assert.equal(l.method,"viable");
 const cases=new Set(),prompts=new Set();
 for(const q of [l.example,...l.questions]){
   const edges=[...q.prompt.matchAll(/(I\d+)—([a-zA-Z])→(I\d+)/g)];
   const input=q.prompt.match(/待查符号串：([A-Za-z]+)。/)[1];
   let state="I0",path=[state];
   for(const ch of input){
     const options=edges.filter(m=>m[1]===state&&m[2]===ch);
     if(!options.length) break;
     assert.equal(options.length,1);
     path.push(state=options[0][3]);
   }
   const valid=path.length===input.length+1;
   const ans=[path.join("→"),valid?"无":String(path.length),valid?"是":"否"];
   assert.deepEqual(grade(q,ans),[]);
   assert.deepEqual(q.answers,ans);
   assert.equal(q.steps.length,3);
   for(let i=0;i<3;i++)assert.deepEqual(grade(q,ans.with(i,"未知")).map(e=>e.name),[q.fields[i]]);
   cases.add(ans[1]);prompts.add(q.prompt);
 }
 assert.ok(cases.has("无")&&cases.size>=4);
 assert.equal(prompts.size,12);
});
