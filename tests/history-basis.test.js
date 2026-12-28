import test from 'node:test';
import assert from 'node:assert/strict';
import { historyBasis } from '../src/history-basis.js';
import { indexPapers } from '../src/papers.js';
import { simulationOptions, assembleSimulation } from '../src/simulation.js';

const single = (stem, total = 50) => `满分${total}分\n一、简答题\n1.（${total}分）${stem}`;
function course(...sources) {
  const files = sources.map(([id, name, text, flags]) =>
    ({id, name, role:'试卷', results:[{text, loc:1}], ...flags}));
  return {files, pages:files.map((f,id)=>({id,file:f.id,on:true,...f.results[0]})),
    groups:[{}], exam:{exam:new Date(2025,5,1).getTime()}, lessons:{},history:[]};
}

test('同一整卷按合卷键拼接、按内容去重，隔离来源不返回任何信息', () => {
  const c = course(['a','2024试卷上','满分50分\n一、简答题',{bundle:'上下卷'}],
    ['b','下卷','1.（50分）解释合成术语',{bundle:'上下卷'}],
    ['cc','2024试卷上副本','满分50分\n一、简答题'],
    ['d','2024试卷副本',single('解释合成术语')]);
  indexPapers(c.files);
  const snapshot = structuredClone(c);
  const result = historyBasis(c);
  assert.deepEqual(result.papers.map(p=>[p.id,p.year,p.eligible,p.total,p.subtotal]), [['a',2024,true,50,50]]);
  assert.equal(result.count,1);
  assert.equal(result.scale,50);
  const [{questions,...metadata}] = result.papers;
  assert.equal(questions[0].points,50);
  assert.equal(questions[0].refs[0].file,'b');
  assert.doesNotMatch(JSON.stringify(metadata),/合成术语/);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
  assert.deepEqual(c,snapshot);
  for (const flag of ['hold','holdoutSource','failed','overlap','duplicate']) {
    const hidden = course(['z','2023不公开试卷',single('不公开题目'),{[flag]:true}]);
    assert.deepEqual(historyBasis(hidden),historyBasis(course()));
  }
  const leak = course(['r','保留试卷','1. 绝不能出现的合成预留试题内容',{hold:true}],
    ['s','2024不应展示试卷',single('绝不能出现的合成预留试题内容')]);
  assert.deepEqual(historyBasis(leak).papers,[]);
});

test('只用卷首和名称判年，确认只补未知年份，不能越过样卷、当年、范围或对账限制', () => {
  const c = course(['old','试卷','2024期末卷\n'+single('甲')],['now','2025试卷',single('乙')],
    ['later','2024-2026试卷',single('丙')],['sample','2022样卷',single('丁')],
    ['mock','2023试卷','2023模拟卷\n'+single('戊')],['none','试卷',single('题中2020年的数据')],
    ['off','2022试卷',single('己')],['missing','2023试卷','一、简答题\n1.（10分）庚'],
    ['bad','2022试卷',single('辛').replace('满分50','满分20')]);
  c.pages[6].on = false;
  const {papers,count} = historyBasis(c);
  assert.equal(count,1);
  assert.equal(papers[0].year,2024);
  assert.equal(papers[5].year,null);
  assert.equal(papers[7].subtotal,10);
  assert.equal(papers[7].total,null);
  for (const [i,pattern] of [[1,/年/],[2,/年/],[3,/样卷/],[4,/模拟/],[5,/年份/],[6,/范围/],[7,/总分/],[8,/不符/]]) {
    assert.match(papers[i].reason,pattern);
    assert.ok(!papers[i].questions);
  }
  c.paperConfirmations = Object.fromEntries(papers.map(p=>[p.id,p.stamp]));
  const next = historyBasis(c);
  assert.deepEqual(next.papers.filter(p=>p.eligible).map(p=>p.id),['old','none']);
  assert.equal(next.papers[5].confirmed,true);
  c.pages[5].text = c.files[5].results[0].text = single('换过的题');
  assert.equal(historyBasis(c).count,1);
  const local = course(['a',`${new Date().getFullYear()}试卷`,single('本年度')]);
  delete local.exam;
  assert.equal(historyBasis(local).scale,null);
});

test('混合满分按套等权，难度指数只用明确分值，冲突和未标注不补猜', () => {
  const c = course(['a','2024试卷',`总分50分
一、简答题
1.（10分）难度：容易。甲
2.（20分）难度：较难。乙
3.（10分）难度：基础，难度：中等。丙
4.（10分）难度：基础或困难。丁`],['b','2023试卷',single('难度为中档。戊',150)],
    ['c','2022试卷',single('基础概念辨析',100)]);
  const result = historyBasis(c);
  assert.equal(result.scale,100);
  assert.equal(result.count,3);
  assert.equal(result.difficulty.count,2);
  assert.equal(result.difficulty.index,2.17);
  assert.equal(result.difficulty.knownPercent,53.33);
  assert.deepEqual(result.difficulty.distribution,{基础:6.67,中等:33.33,困难:13.33});
  const unknown = historyBasis(course(['a','2020试卷',single('难度：基础，中等。示意')]));
  assert.deepEqual(unknown.difficulty,{count:0,index:null,knownPercent:0,distribution:{基础:0,中等:0,困难:0}});
});

function simulations() {
  const calc = basic => `满分100分
一、计算题
1.（${basic}分）难度：基础。根据欧姆定律，电阻为17Ω，端电压为34V，求电流。
2.（${100-basic}分）难度：中等。两只电阻串联，求总电阻、总电流和第二只电阻分压。`;
  return course(['high','2024试卷',calc(90)],['low','2023试卷',calc(10)],['mid','2022试卷',calc(50)],
    ['current','2025试卷',calc(49)],
    ['a','讲义甲','欧姆定律 U=IR，根据电压与电阻求电流。',{role:'课件'}],
    ['b','讲义乙','串联电阻的总电阻与电流、分压计算。',{role:'课件'}]);
}

test('推荐分布最接近的可开卷源，缺候选、缺题、非往年卷不推荐', () => {
  const c = simulations();
  const options = simulationOptions(c);
  assert.ok(options.every(o=>!o.gaps.length));
  assert.equal(historyBasis(c,options).recommended,'mid');
  assert.equal(historyBasis(c).recommended,null);
  assert.equal(historyBasis(c,options.filter(o=>o.id==='current')).recommended,null);
  assert.equal(assembleSimulation(c,'mid').length,2);
  c.pages[4].on = false;
  assert.equal(historyBasis(c,simulationOptions(c)).recommended,null);
  assert.throws(()=>assembleSimulation(c,'mid'),/未见题/);
});

test('统计困难题不表示能组卷，缺难度和等级冲突仍阻止严格仿真', () => {
  for (const label of ['困难','基础，中等','简单或容易','']) {
    const c = simulations();
    c.files[0].results[0].text = c.pages[0].text = c.pages[0].text.replace('基础',label);
    const [option] = simulationOptions(c);
    assert.match(option.gaps.join('；'),/难度/);
    assert.equal(historyBasis(c,[option]).recommended,null);
    assert.throws(()=>assembleSimulation(c,'high'),/难度/);
  }
});
