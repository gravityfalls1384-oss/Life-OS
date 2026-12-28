import test from 'node:test';
import assert from 'node:assert/strict';
import {STORAGE_KEY, LEGACY_STORAGE_KEY, emptyState, validState, readState, saveState, removeExpired, taskOccursOn, habitSuccessRate, overlapMinutes, calculateDayMetrics, addXpOnce, reverseXp, levelFromXp, isDone, setTaskDone} from '../public/src/data.js';
function storage(initial=null){let value=initial;return {getItem:k=>k===STORAGE_KEY?value:null,setItem:(k,v)=>{assert.equal(k,STORAGE_KEY);value=v}}}
const record=(id,type='task',extra={})=>({id,type,title:'مورد',...extra});
test('fresh store and roundtrip',()=>{const s=storage();assert.deepEqual(readState(s),emptyState());const state=emptyState();state.items.push(record('t'));saveState(s,state);assert.deepEqual(readState(s),state)});
test('refuse corrupted and unsupported storage without overwriting',()=>{for(const raw of ['broken','{"version":2,"items":[],"habitLogs":[]}','{"version":1,"items":[{}],"habitLogs":[]}']){const s=storage(raw);assert.throws(()=>readState(s));assert.equal(s.getItem(STORAGE_KEY),raw)}});
test('reject duplicate ids, unknown types, malformed finance and logs',()=>{for(const items of [[record('a'),record('a')],[record('a','unknown')],[record('a','finance',{category:'expense',amount:'1e3',date:'2026-12-25'})]])assert.equal(validState({...emptyState(),items}),false);let state={...emptyState(),habitLogs:[{habitId:'h',date:'2026-12-25',status:'standard'},{habitId:'h',date:'2026-12-25',status:'ideal'}]};assert.equal(validState(state),false)});
test('saved amount is a whole bounded amount',()=>{for(const amount of ['1','1000000000000'])assert.equal(validState({...emptyState(),items:[record('f','finance',{category:'expense',amount,date:'2026-12-25'})]}),true);for(const amount of ['0','-1','1.5','1000000000001'])assert.equal(validState({...emptyState(),items:[record('f','finance',{category:'expense',amount,date:'2026-12-25'})]}),false)});
test('storage failures propagate and invalid state is not written',()=>{const s=storage('old');assert.throws(()=>saveState(s,{version:1}));assert.equal(s.getItem(STORAGE_KEY),'old');assert.throws(()=>saveState({setItem(){throw new Error('quota')}},emptyState()),/quota/)});
test('trash retention boundary, future timestamps and habit logs',()=>{const day=86400000,now=Date.parse('2026-12-25T12:00:00Z'),iso=t=>new Date(t).toISOString();const state={...emptyState(),items:[record('old','habit',{deletedAt:iso(now-15*day)}),record('young','task',{deletedAt:iso(now-15*day+1)}),record('future','task',{deletedAt:iso(now+day)}),record('live')],habitLogs:[{habitId:'old',date:'2026-12-01',status:'ideal'},{habitId:'other',date:'2026-12-01',status:'standard'}]};const result=removeExpired(state,now);assert.equal(result.removed,1);assert.deepEqual(result.state.items.map(x=>x.id),['young','future','live']);assert.equal(result.state.habitLogs.length,1);assert.equal(state.items.length,4)});

test('note blocks validate and legacy bodies remain supported',()=>{
 const item=record('n','note',{body:'یادداشت قدیمی'});
 assert.equal(validState({...emptyState(),items:[item]}),true);
 item.blocks=[{id:'b1',type:'heading',text:'عنوان'},{id:'b2',type:'todo',text:'کار',checked:false},{id:'b3',type:'text',text:'متن'}];
 assert.equal(validState({...emptyState(),items:[item]}),true);
 item.blocks.push({id:'b1',type:'text',text:'تکراری'});
 assert.equal(validState({...emptyState(),items:[item]}),false);
 item.blocks=[{id:'b',type:'todo',text:'کار',checked:'yes'}];
 assert.equal(validState({...emptyState(),items:[item]}),false);
});

test('recurring tasks and habit success exclude unscheduled days',()=>{
 const daily={id:'t',type:'task',title:'روزانه',date:'2026-12-20',recurrence:'daily'};
 const weekly={id:'w',type:'task',title:'هفتگی',date:'2026-12-20',recurrence:'weekly'};
 assert.equal(taskOccursOn(daily,'2026-12-26'),true);
 assert.equal(taskOccursOn(weekly,'2026-12-27'),true);
 assert.equal(taskOccursOn(weekly,'2026-12-26'),false);
 const habit={id:'h',type:'habit',title:'ورزش',frequency:'weekdays',startDate:'2026-12-20'};
 const logs=[{habitId:'h',date:'2026-12-21',status:'standard'},{habitId:'h',date:'2026-12-22',status:'ideal'}];
 assert.equal(habitSuccessRate(habit,logs,'2026-12-26',7),40);
});

test('capacity unions overlapping events and reports real task load',()=>{
 const state=emptyState();
 state.items.push(
  {id:'e1',type:'event',title:'جلسه اول',date:'2026-12-26',time:'10:00',duration:'60'},
  {id:'e2',type:'event',title:'جلسه دوم',date:'2026-12-26',time:'10:30',duration:'60'},
  {id:'t1',type:'task',title:'کار',date:'2026-12-26',status:'planned',estimateMinutes:90,priority:1},
  {id:'f1',type:'task',title:'شناور',status:'inbox',estimateMinutes:30,priority:3}
 );
 assert.equal(overlapMinutes(state.items.filter(x=>x.type==='event')),90);
 const metrics=calculateDayMetrics(state,'2026-12-26');
 assert.equal(metrics.usedMinutes,90);
 assert.equal(metrics.taskMinutes,90);
 assert.equal(metrics.freeMinutes,750);
 assert.equal(metrics.remainingMinutes,660);
 assert.equal(metrics.floating.length,1);
});

test('XP ledger is idempotent, reversible, and levels are derived',()=>{
 const state=emptyState();
 assert.equal(addXpOnce(state,{sourceId:'t1',occurrenceId:'t1:2026-12-26',delta:25,reason:'انجام'}),true);
 assert.equal(addXpOnce(state,{sourceId:'t1',occurrenceId:'t1:2026-12-26',delta:25,reason:'تکراری'}),false);
 assert.equal(reverseXp(state,'t1','t1:2026-12-26','بازشدن'),true);
 assert.equal(reverseXp(state,'t1','t1:2026-12-26','تکراری'),false);
 assert.equal(state.xpLedger.reduce((sum,x)=>sum+x.delta,0),0);
 assert.equal(levelFromXp(0).level,1);
 assert.equal(levelFromXp(100).level,2);
});

test('recurring task completion is stored per occurrence',()=>{
 const state=emptyState();
 const task={id:'r',type:'task',title:'تکراری',date:'2026-12-20',recurrence:'daily',status:'planned'};
 state.items.push(task);
 setTaskDone(state,task,'2026-12-26',true);
 assert.equal(isDone(task,'2026-12-26'),true);
 assert.equal(isDone(task,'2026-12-27'),false);
 assert.deepEqual(task.completedDates,['2026-12-26']);
 setTaskDone(state,task,'2026-12-26',false);
 assert.equal(isDone(task,'2026-12-26'),false);
});

test('legacy v1 storage migrates without losing core records',()=>{
 const legacy={version:1,items:[{id:'old-task',type:'task',title:'قدیمی',date:'2026-12-26',done:false},{id:'old-habit',type:'habit',title:'عادت قدیمی'}],habitLogs:[{habitId:'old-habit',date:'2026-12-26',status:'standard'}]};
 const s={getItem:key=>key===LEGACY_STORAGE_KEY?JSON.stringify(legacy):null,setItem(){}};
 const migrated=readState(s);
 assert.equal(migrated.version,2);
 assert.equal(migrated.items.find(x=>x.id==='old-task').status,'planned');
 assert.equal(migrated.items.find(x=>x.id==='old-habit').frequency,'daily');
 assert.equal(validState(migrated),true);
});
