import test from 'node:test';
import assert from 'node:assert/strict';
import {runLab,labView} from '../src/lab.js';
import {mockHistory} from '../src/exam-report.js';
const paper='满分100分\n一、分析（40分）\n1. 分析输入。\n二、证明（60分）\n2. 说明理由。';
const course=(text=paper)=>({files:[{id:'p',name:'试卷',role:'试卷',hold:true,results:[{text,loc:1}]}],pages:[],lessons:{},history:[],exam:{goal:60,budget:30}});
const start={op:'exam',paper:'p',count:2,minutes:10};
const grade={op:'grade',index:0,value:25,basis:'教师量表第一步 25 分，第二步缺条件',cause:'条件遗漏'};
async function take(c){await runLab(c,start,100);assert(!labView(c).lab.items[0].answers);await runLab(c,{op:'submit',answers:[['有过程'],['']]},62000);}
test('预留卷部分分对账，改判与撤销不重复计时；退出后可复核，改源后失效',async()=>{
 let c=course();await take(c);assert.equal(c.exam.budget,28);assert.equal(c.lab.points.pending,100);
 for(const bad of [{value:-1},{value:41},{value:null},{basis:''},{value:1.031}])await assert.rejects(runLab(c,{...grade,...bad}));
 await runLab(c,grade);assert.deepEqual(c.lab.points,{earned:25,max:100,lost:15,pending:60});assert.equal(c.lab.gap.high,35);
 await runLab(c,{...grade,value:30});await runLab(c,{op:'undoGrade',index:0});assert.equal(c.lab.points.earned,25);
 await runLab(c,{op:'leave'});c=JSON.parse(JSON.stringify(c));assert.equal(mockHistory(c)[0].points.earned,25);assert.equal(c.completed.length,1);
 await runLab(c,{op:'report',index:0});assert.equal(c.lab.results[0].grade.basis,grade.basis);await runLab(c,{op:'undoGrade',index:0});assert.equal(c.lab.points.pending,100);await runLab(c,{op:'leave'});
 c.files[0].results[0].text+='修订';assert.deepEqual(mockHistory(c),[]);await assert.rejects(runLab(c,{op:'report',index:0}));
});
test('分值未知、仅小题分、满分冲突不猜总分；不可靠卷不算独立',async()=>{
 for(const text of [paper.replace('40分','每题4分'),paper.replace('100分','120分'),paper.replace('40分','')]){const c=course(text);c.files[0].blindUnsafe=true;await take(c);assert.equal(c.lab.points,null);assert(c.lab.review);}
});

test('第一场完成时标记相似卷，保留首场原始曝光状态及复核资格',async()=>{
 const c=course(paper.replace('分析输入','分析这个确定性状态转换表中各状态之间的依赖关系与输入'));
 c.files.push({...structuredClone(c.files[0]),id:'p2',name:'备用试卷',results:[{text:c.files[0].results[0].text.replace('分析这个','研究这个').replace('说明理由','论证理由'),loc:1}]});
 await take(c);assert.equal(c.lab.review,false);await runLab(c,{op:'leave'});
 await runLab(c,{...start,paper:'p2'},90000);assert.equal(c.lab.review,true);
 await runLab(c,{op:'submit',answers:[[''],['']]},91000);await runLab(c,{op:'leave'});
 await runLab(c,{op:'report',index:1});assert.equal(c.lab.review,false);await runLab(c,grade);
});
