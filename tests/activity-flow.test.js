'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {traceActivity} = require('../scripts/activity-flow');
const base = {role:'sample',day:'2026-12-12',kind:'beast',remaining:2};
function run(steps, options={}) {
  const context = {...base,...options};
  return traceActivity(context, steps.map(([step, ms, extra])=>({...context, step, ms, ...extra})));
}
const entry = [['entered',0],['targetReached',700],['battleStarted',900,{id:'a'}]];
const first = [...entry,['retreated',3900],['rewardShown',5000],['rewardConfirmed',6000]];
test('two beast rounds require two distinct fights, confirmations and refreshed quotas',()=>{
  const result = run([...first,['mapReady',8000,{remaining:1}],['targetReached',8100],
    ['battleStarted',8500,{id:'b'}],['retreated',11500],['rewardShown',12000],
    ['rewardConfirmed',12100],['mapReady',12500,{remaining:0}],['left',13000]]);
  assert.equal(result.reason,null);
  assert.equal(result.rewards,2);
  assert.equal(run([], {remaining:0}).phase,'done');
  assert.equal(run([...first,['mapReady',6200,{remaining:0}],['left',6300]],{remaining:1}).phase,'done');
});
test('timer starts on battle, not entry, and never implies settlement',()=>{
  assert.match(run([...entry,['retreated',3899]]).reason,/3 秒/);
  assert.equal(run(first.slice(0,-1)).rewards,0);
  assert.match(run([...first,['mapReady',7000,{remaining:2}]]).reason,/不一致/);
  assert.equal(run([...first,['rewardConfirmed',6200]]).rewards,1);
  assert.match(run([...first,['mapReady',6500,{remaining:1}],['targetReached',6600],
    ['battleStarted',6800,{id:'a'}]]).reason,/重复/);
});
test('fox can use native auto battle and finish without retreat; synthetic scenario only',()=>{
  const steps=[['entered',0],['battleStarted',200,{id:'a'}],['rewardShown',500],
    ['rewardConfirmed',700],['left',1000]];
  assert.equal(run(steps,{kind:'fox',autoBattle:true}).reason,null);
  assert.equal(run(steps,{kind:'fox',autoBattle:false}).rewards,0);
  assert.equal(run([...first,['left',7000]],{kind:'fox'}).phase,'done');
});
test('stop on context loss, cancellation or out-of-order events',()=>{
  for(const extra of [{kind:'fox'},{role:'other'},{day:'2026-12-13'}]){
    assert.match(run([...entry,['rewardShown',4000,extra]]).reason,/变化/);
  }
  assert.match(run([...entry,['cancel',990]]).reason,/停止/);
  assert.match(run([...entry,['rewardShown',899]]).reason,/时间/);
});
