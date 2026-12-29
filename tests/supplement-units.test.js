import test from 'node:test';
import assert from 'node:assert/strict';
import {template, local, grade} from '../src/learn.js';
import {supplementSkill, supplementUnits} from '../src/supplement-units.js';
import {availableLesson, matches, questionKey, reservedKeys, teachingLesson} from '../src/questions.js';
import {current, startQuestion, recordExposure, submit, revisitError, unseenKeys} from '../src/training.js';
import {topicInfo} from '../src/topics.js';
import {guideStep, guidedView} from '../src/guided.js';
import {labView, runLab} from '../src/lab.js';
import {diagnose} from '../src/pathway.js';

const yes = value => value ? '是' : '否';
// Read only the public stems; use a register interpreter, enumeration, a
// regex engine and a grammar walk rather than the generators' intermediates.
const solve = {
  reuseValue(text) {
    const vars = {};
    for (const [,name,left,op,right] of text.matchAll(/([xyztu])=([xy]|\d+)(?:([+*-])([xy]|\d+))?/g)) {
      if (name === 'u' && vars.u !== undefined) break;
      const a = vars[left] ?? Number(left), b = vars[right] ?? Number(right);
      vars[name] = ({'+':a+b, '-':a-b, '*':a*b})[op] ?? a;
    }
    return [vars.t, vars.u, yes(vars.t === vars.u)];
  },
  compilerPorts(text) {
    const [,m,n,extra] = text.match(/(\d+) 种源语言到 (\d+) 种目标平台.*增加一种(源语言|目标平台)/);
    const pairs = (a,b) => Array.from({length:a},()=>Array(b).fill(1)).flat().length;
    const old = pairs(+m,+n);
    return [old,+m + +n,pairs(+m + Number(extra==='源语言'), +n + Number(extra==='目标平台')) - old];
  },
  tokenPattern(text) {
    const [,rule,input] = text.match(/词法规则 ([ab]\(a\|b\)\*[ab]+).*输入 ([ab]+)/);
    const longest = input.match(new RegExp('^'+rule))?.[0] || '';
    return [yes(input[0] === rule[0]), yes(input === longest), longest.length];
  },
  treeWitness(text) {
    const word = text.match(/目标串 (.*?)。/)[1];
    let depth = 0;
    const roots = [];
    for (const [i,ch] of [...word].entries()) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (!'+*'.includes(ch)) continue;
      const a = word.slice(0,i), b = word.slice(i+1);
      roots.push(depth ? '无' : a.length > 1 ? `[${a}]${ch}${b}` : `${a}${ch}[${b}]`);
    }
    return [...roots,yes(!roots.includes('无'))];
  },
  handleStep(text) {
    const rules = Object.fromEntries([...text.matchAll(/([SAB])→([ABabc]+)/g)].map(([,k,v])=>[k,v]));
    const forms = ['S'];
    let handle;
    while (/[SAB]/.test(forms.at(-1))) {
      forms.push(forms.at(-1).replace(/[SAB](?!.*[SAB])/, key=>handle=rules[key]));
    }
    assert.ok(text.includes(`句子 ${forms.at(-1)}。`));
    return [handle,forms.at(-2),forms.at(-3)];
  },
  wordCount(text) {
    const [,symbols,n] = text.match(/\{(.*?)\}.*长度恰为 (\d+)/);
    let strings = [''];
    for(let j=0;j<+n;j++) strings = strings.flatMap(x=>symbols.split(',').map(y=>x+y));
    return [strings.length,strings.filter(x=>/^a/.test(x)).length,strings.filter(x=>/^[^a]/.test(x)).length];
  },
};
for (const method of Object.keys(supplementUnits)) test(method+'：独立验算所有题面，逐栏注错和定位',()=>{
  const l = template(method), all = [l.example,...l.questions];
  assert.equal(new Set(all.map(questionKey)).size,all.length);
  for (const [j,q] of all.entries()) {
    const answers = solve[method](q.prompt).map(String);
    assert.deepEqual(q.answers,answers);
    assert.deepEqual(grade(q,answers),[]);
    for(const [i,name] of q.fields.entries()) {
      const errors = grade(q,answers.with(i,'错误'));
      assert.deepEqual(errors.map(e=>e.name),[name]);
      assert.ok(errors[0].help);
      if (!j) continue;
      const d=diagnose({...l,index:j-1,result:{errors,confidence:4}});
      assert.equal(d.focus,i);
      assert.ok(d.probe);
    }
  }
});

test('值追踪只接受同句优化线索，不拼接标题或替代控制流任务',()=>{
  assert.equal(supplementSkill('对中间代码进行优化。'), 'reuseValue');
  for (const text of ['中间代码生成。机器代码优化。', '目标代码优化；中间代码生成',
    '中间代码优化：按跳转指令划分基本块', '中间代码生成四元式，代码优化划分基本块'])
    assert.equal(supplementSkill(text), null, text);
});

const allow = () => false;
const page = text => ({id:0, on:true, file:'demo', loc:'页1', text});
function fixture(p) {
  const l = {...local(p),index:0,stage:'lesson'};
  return {pages:[p],files:[],groups:[{}],active:0,lessons:{0:l},history:[]};
}
test('只有原技能因预留不可用且正文支持另一操作时才切换，证据按新技能归属',()=>{
  const p = page('如何用分析树证明文法二义性'), c=fixture(p), primary=c.lessons[0];
  assert.equal(primary.method,'ambiguity');
  c.seen=primary.questions.map(questionKey);
  assert.equal(availableLesson(c,p).method,'ambiguity');
  c.reserved=[...c.seen];
  const alt=availableLesson(c,p);
  assert.equal(alt.method,'treeWitness');
  assert.equal(topicInfo(c,p).method,alt.method);
  assert.ok([alt.example,...alt.questions].every(q=>!c.reserved.includes(questionKey(q))));
  c.reserved.push(...alt.questions.map(questionKey));
  assert.equal(availableLesson(c,p),null);
  assert.notEqual(teachingLesson(c,p,allow)?.method,'treeWitness');
  assert.equal(supplementSkill('编译器构造：词法分析、语法分析和文法'),null);
  assert.equal(supplementSkill('不考正规表达式的单词匹配'),null);
});

test('带做和换题不重复使用同一题，重启后仍排除',()=>{
  let c=fixture(page('词法分析的正规表达式与单词匹配'));
  assert.equal(c.lessons[0].method,'tokenPattern');
  guideStep(c,{op:'start'},allow);
  const key=questionKey(guidedView(c,c.lessons[0],allow));
  c=JSON.parse(JSON.stringify(c));
  const l=c.lessons[0];
  assert.ok(!unseenKeys(c,l).has(key));
  startQuestion(c,l);
  assert.notEqual(l.session.key,key);
  assert.equal(l.session.unseenAtStart,true);
});

const motion=t=>`小车从静止开始，以2 m/s²的加速度匀加速运动${t} s，随后匀速行驶6 s。`;
const circuit='R1=6Ω，R2=3Ω，R3=4Ω，R1与R2并联后再与R3串联，电源电压为12V。';
for(const [method,text,other] of [['stagedMotion',motion(4),motion(8)],['mixedCircuit',circuit,circuit.replace('6Ω','12Ω')]]) {
  test(method+'：跨节示范和预留排除，草稿、错步订正与换题分开记账',()=>{
    let c=fixture(page(text));
    const example=local(page(other)).example, key=questionKey(example);
    assert.equal(c.lessons[0].method,method);
    assert.equal(questionKey(c.lessons[0].questions[0]),key);
    const rows=example.prompt.replaceAll(' ','\n').split('\n').map(text=>({text}));
    c.reserved=reservedKeys([{hold:true,results:rows}]);
    assert.deepEqual(c.reserved,[key]);
    assert.ok(!availableLesson(c,c.pages[0]).questions.some(q=>questionKey(q)===key));
    c.reserved=[];
    for(const q of c.lessons[0].questions) assert.equal(matches(q.prompt)[0]?.key,questionKey(q));
    recordExposure(c,example.prompt+'\n答案：'+example.answers.join('/'));
    assert.equal(c.exposures[key],2);
    startQuestion(c,c.lessons[0]);
    assert.notEqual(c.lessons[0].session.key,key);
    const q=current(c.lessons[0]);
    c.lessons[0].session.draft=['123'];
    c=JSON.parse(JSON.stringify(c));
    const l=c.lessons[0];
    startQuestion(c,l);
    assert.deepEqual(l.session.draft,['123']);
    assert.equal(l.session.key,questionKey(q));
    submit(c,l,{answers:q.answers.with(-1,'错'),confidence:4});
    assert.equal(l.result.diagnosis.focus,q.fields.length-1);
    revisitError(l);
    startQuestion(c,l);
    assert.equal(l.session.key,questionKey(q));
    submit(c,l,{answers:q.answers,confidence:4});
    assert.equal(c.history.at(-1).independent,false);
    startQuestion(c,l,true);
    assert.ok(![key,questionKey(q)].includes(l.session.key));
    submit(c,l,{answers:current(l).answers,confidence:4});
    assert.equal(c.history.at(-1).independent,true);
  });
}

test('混联计算在专项训练中保留量纲和完整模型，交卷前不下发答案',async()=>{
  const c=fixture(page(circuit)), q=c.lessons[0].example;
  c.lab={mode:'lesson',phase:'solve',items:[q]};
  assert.deepEqual(Object.keys(labView(c).lab.items[0]).filter(k=>['answers','model','steps','fullTask'].includes(k)),[]);
  await runLab(c,{op:'submit',answers:[['2Ω','6Ω','2000mA','2/3 A']]});
  assert.deepEqual(c.lab.results[0].errors,[]);
});
