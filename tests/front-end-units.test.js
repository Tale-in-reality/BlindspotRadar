import test from 'node:test';
import assert from 'node:assert/strict';
import {detect} from '../src/methods.js';
import {template,grade} from '../src/learn.js';
import {questionKey} from '../src/questions.js';
import {pathway,diagnose} from '../src/pathway.js';

const samples={
  lexicalScan:'词法分析识别单词，区分标识符和整数。',
  frontCheck:'词法分析、语法分析与语义分析各检查什么错误？',
  wordJoin:'字母表上的符号串连接与空串',
  precedenceStep:'算符优先分析，按优先关系判断移进和归约。',
};
test('按组合线索匹配，不把标题、排除项、混合请求或另一种方法当成本题',()=>{
  for(const [k,s] of Object.entries(samples)){
    assert.equal(detect(s),k);
    assert.equal(detect('本次不考'+s),null);
  }
  for(const text of ['单词拼写','语法分析与语义分析','算符优先分析','构造算符优先关系表','算符优先分析的优先函数求法','符号串','词法分析：用有限自动机识别单词','集合与符号串的连接积','词法分析识别单词。符号串的连接。'])assert.equal(detect(text),null,text);
});

// Recompute from the displayed instances, not the templates or their solution steps.
const solve={
  lexicalScan(prompt){
    const input=prompt.split('输入：')[1];
    const words=input.match(/[a-z][a-z0-9]*|[0-9]+|==|[=+]/g);
    assert.equal(words.join(''),input.replaceAll(' ',''));
    const names=words.filter(w=>/^[a-z]/.test(w));
    return [words.length,names.length,new Set(names).size];
  },
  frontCheck(prompt){
    const expr=prompt.split('输入：')[1],ok=/^[ab1+]+$/.test(expr);
    const valid=ok && /^[ab1](?:[+][ab1])*$/.test(expr);
    return [ok?'是':'否',!ok?'跳过':valid?'是':'否',!ok?'词法':!valid?'语法':expr.includes('b')?'语义':'通过'];
  },
  wordJoin(prompt){
    const [,u,v,n,m]=prompt.match(/u=([abε]+)，v=([abε]+)，求 u 的 ([0-9]+) 次幂接 v 的 ([0-9]+) 次幂/);
    const left=u.repeat(n).replaceAll('ε',''),right=v.repeat(m).replaceAll('ε','');
    return [left||'ε',left+right||'ε',(left+right).length];
  },
  precedenceStep(prompt){
    const [,stack,next]=prompt.match(/栈：([^，]+)，向前看：([^。]+)/);
    const top=stack.replaceAll('N','').at(-1);
    // Independent table for these operator pairs, including matching parentheses.
    const rel={'+':{'*':'<','+':'>',')':'>'},'*':{'+':'>','*':'>',')':'>'},'(':{')':'=','+':'<','*':'<'}}[top][next];
    assert(rel && prompt.includes(top+rel+next));
    return [top,rel,rel==='>'?'归约':'移进'];
  },
};
for (const k of Object.keys(samples)) test(k+'：从题面独立求解，逐栏注错核对提示、自检和诊断',()=>{
  const l=template(k), all=[l.example,...l.questions];
  assert.equal(new Set(all.map(questionKey)).size,12);
  assert.equal(pathway(l,{text:samples[k]}).checks.length,3);
  const cases=new Set();
  for(const [j,q] of all.entries()){
    const expected=solve[k](q.prompt).map(String);
    cases.add(expected.join('/'));
    assert.deepEqual(q.answers,expected);
    assert.deepEqual(grade(q,expected),[]);
    for(const [i,name] of q.fields.entries()){
      const errors=grade(q,expected.with(i,'错'));
      assert.equal(errors.length,1);assert.equal(errors[0].name,name);assert(errors[0].help);
      if(j){const d=diagnose({...l,index:j-1,result:{errors,confidence:4}});assert.equal(d.focus,i);assert(d.probe);}
    }
  }
  assert(cases.size>=4);
});
