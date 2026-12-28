import test from "node:test";
import assert from "node:assert/strict";
import {local} from "../src/learn.js";
import {guideStep, guidedView} from "../src/guided.js";
import {current, startQuestion, unseenKeys} from "../src/training.js";
import {questionKey} from "../src/questions.js";

function fixture(){
  const page={id:0,file:"f",loc:"页1",on:true,text:"编译器把源语言翻译为等价的目标语言。"};
  return {pages:[page],lessons:{0:{...local(page),index:0,stage:"lesson"}},active:0,history:[],groups:[{}]};
}
const allow=()=>false;
test("带做一次只出一栏；首次错误、求助、重启、重练不冒充独立完成",()=>{
  let c=fixture();
  const step=(op,value)=>guideStep(c,{op,value},allow);
  const view=()=>guidedView(c,c.lessons[0],allow);
  step("start");
  const q=c.lessons[0].questions.find(q=>q.prompt===view().prompt);
  assert(q);
  assert.equal(view().done.length,0);
  assert.equal(view().field,q.fields[0]);
  assert(!JSON.stringify(view()).includes(q.steps[0]));
  step("try","错");assert(view().feedback);
  c=structuredClone(c);
  assert.equal(view().errors,1);
  step("show");assert.equal(view().done[0].helped,true);
  for(const answer of q.answers.slice(1))step("try",answer);
  assert(view().complete);
  assert.equal(c.history.length,0);
  assert(!unseenKeys(c,c.lessons[0]).has(questionKey(q)));
  step("retry");
  assert.equal(view().done.length,0);
  assert.equal(view().errors,1);
  startQuestion(c,c.lessons[0]);
  assert.notEqual(current(c.lessons[0]).prompt,q.prompt);
  assert.throws(()=>step("show"));
});
test("最后一道独立题保留给闭卷；范围改变、隔离、资料修改后不泄漏",()=>{
  const c=fixture(),l=c.lessons[0];
  l.questions=l.questions.slice(0,1);
  guideStep(c,{op:"start"},allow);
  assert.equal(guidedView(c,l,allow).prompt,l.example.prompt);
  assert.equal(unseenKeys(c,l).size,1);
  assert.equal(guidedView(c,l,()=>true),undefined);
  c.pages[0].on=false;
  assert.equal(guidedView(c,l,allow),undefined);
  c.pages[0].on=true;c.pages[0].text+="已变动";
  assert.throws(()=>guideStep(c,{op:"show"},allow));
});
