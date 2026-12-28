import test from 'node:test';
import assert from 'node:assert/strict';
import { detect } from '../src/methods.js';
import { local, grade } from '../src/learn.js';
import { questionKey } from '../src/questions.js';
import { current, startQuestion, submit, revisitError, practiceView } from '../src/training.js';
import { pathway, reviseDiagnosis } from '../src/pathway.js';

const cues = {
  compiler:'编译器把源语言写的程序翻译成目标语言的等价程序。',
  grammarType:'文法分类：1 型文法、2 型文法、3 型文法。产生式的左右部。',
  lrStep:'LR（1）分析器运行：移进与归约、状态出栈。',
};
test('题型依赖实质线索，不按章节号、否定句或相似术语推断', () => {
  for (const [key,text] of Object.entries(cues)) {
    assert.equal(detect(text),key);
    assert.equal(detect('不考'+text),null);
  }
  for(const text of ['编译原理','LR分析','LR 分析表的冲突消解','SLR分析算法','文法和语言的分类','判断语言是否正则','翻译软件 源语言 目标语言'])
    assert.equal(detect(text),null,text);
  assert.equal(detect('LR分析器的逻辑结构：见图'),'lrStep');
  assert.equal(detect('文法分类：正规文法与上下文无关文法'),'grammarType');
});

// Reconstruct each answer from the public prompt only, never the generator's intermediate values.
function compiler(text) {
  const [,x,a,b,c,d] = text.match(/x=(-?\d+).*?源：\(x([+-]\d+)\)×(\d+).*?目标：x×(\d+)([+-]\d+)/).map(Number);
  const source = n => (n+a)*b, target = n => n*c+d;
  // Two distinct points determine an affine function.
  return [source(x),target(x),[0,1].every(n=>source(n)===target(n))?'等价':'不等价'];
}
function grammarType(text) {
  const rules = [...text.matchAll(/([a-zA-Z]+)→([a-zA-Z]+)/g)].map(m=>m.slice(1));
  assert(rules.length>=3);
  const single = rules.every(([l])=>/^[A-Z]$/.test(l));
  const expands = rules.every(([l,r])=>r.length>=l.length);
  const linear = [/^[a-z][A-Z]?$/, /^[A-Z]?[a-z]$/].some(re=>rules.every(([,r])=>re.test(r)));
  return [single?'是':'否',expands?'是':'否',single?(linear?3:2):expands?1:0];
}
function lrStep(text) {
  if(text.startsWith('归约轨迹')) {
    const [,before,after,body] = text.match(/S→([a-z]*)A([a-z]+)，A→([a-zε]+)/);
    const stack=[0];
    let input=text.match(/输入为 ([a-z]+)\$/)[1];
    const edges=[...text.matchAll(/(\d+)—([a-zA-Z])→(\d+)/g)];
    function push(sym) {
      const edge=edges.find(m=>Number(m[1])===stack.at(-1)&&m[2]===sym);
      assert(edge);stack.push(Number(edge[3]));
    }
    while (input!==after) {
      assert(input.length);push(input[0]);input=input.slice(1);
    }
    const count=body==='ε'?0:body.length;
    const consumed=stack.length-1;
    for(let j=0;j<count;j++)stack.pop();
    assert.equal(stack.length,before.length+1);push('A');
    return [consumed,count,stack.at(-1),input[0]];
  }
  const stack = text.match(/状态栈：([\d ]+)；/)[1].split(' ');
  const input = text.match(/剩余输入：([a-z$]+)/)[1];
  const [,state,sym,act,num] = text.match(/ACTION\[(\d+),([a-z$])\]=([sr])(\d+)/);
  assert.equal(stack.at(-1),state);assert.equal(sym,input[0]);
  if(act==='s') return ['移进',0,num,input[1]];
  const [,id,left,right] = text.match(/产生式(\d+)：([A-Z])→([a-zε]+)/);
  assert.equal(id,num);
  const n=right==='ε'?0:right.length;
  for(let i=0;i<n;i++)stack.pop();
  const entry=[...text.matchAll(/GOTO\[(\d+),([A-Z])\]=(\d+)/g)].find(m=>m[1]===stack.at(-1)&&m[2]===left);
  return ['归约',n,entry[3],input[0]];
}
for (const [key,solve] of Object.entries({compiler,grammarType,lrStep})) {
  test(key+'：从题面独立重算示范与变式，逐格注错、诊断、订正和换题',()=>{
    const p={text:cues[key],on:true,id:0,file:'demo',loc:'页1'};
    const lesson=local(p);assert.equal(lesson?.method,key);
    const all=[lesson.example,...lesson.questions];
    assert(all.length>=12);assert.equal(new Set(all.map(questionKey)).size,all.length);
    for(const q of all){
      const answers=solve(q.prompt).map(String);
      assert.deepEqual(q.answers,answers,q.prompt);assert.deepEqual(grade(q,answers),[]);
      assert.equal(q.steps.length,answers.length);
      for(const [i,field] of q.fields.entries()) {
        const wrong=answers.with(i,'错误');
        const errors=grade(q,wrong);assert.deepEqual(errors.map(e=>e.name),[field]);assert(errors[0].help);
      }
    }
    for(const [i,field] of lesson.questions[0].fields.entries()) {
      const l={...lesson,index:0};
      const c={pages:[p],active:0,lessons:{0:l},history:[]};
      startQuestion(c,l);const q=current(l);
      assert(!JSON.stringify(practiceView(c,l)).includes('"answers"'));
      const wrong=q.answers.with(i,'错误');submit(c,l,{answers:wrong,confidence:4});
      assert.equal(l.result.diagnosis.focus,i);assert(l.result.diagnosis.probe);
      reviseDiagnosis(c,undefined,0);revisitError(l);assert.equal(l.remedy.field,field);
      assert.equal(pathway(l,p).checks[0].index,i);
      startQuestion(c,l);assert.deepEqual(l.session.draft,wrong);
      submit(c,l,{answers:q.answers,confidence:4});assert(!c.history.at(-1).independent);
      startQuestion(c,l,true);assert.notEqual(current(l).prompt,q.prompt);
      submit(c,l,{answers:solve(current(l).prompt).map(String),confidence:4});assert(c.history.at(-1).independent);
    }
  });
}

test('LR 轨迹包括空串、单符号和多符号归约，不能只改状态号',()=>{
  const pool=local({text:cues.lrStep}).questions.filter(q=>q.prompt.startsWith('归约轨迹'));
  assert(pool.length>=8);
  assert(new Set(pool.map(q=>lrStep(q.prompt)[1])).size>=3);
});
