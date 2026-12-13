'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {adapter,enterBoss,foxDelay}=require('../app/src/main/boss-entry');

function simulate(states,kind='beast'){
 let time=0;
 const calls=[];
 const call=async action=>{
  calls.push(action);
  if(action==='enter')return 'sent';
  return states.length>1?states.shift():states[0];
 };
 return {calls,run:()=>enterBoss({kind,call,now:()=>time,sleep:async ms=>{time+=ms;},notify(){}})};
}
test('enter only once, including delayed map transitions and timeouts',async()=>{
 const s=simulate(['loading','open','open','moving','inside:17']);
 assert.deepEqual(await s.run(),{scene:17});
 assert.equal(s.calls.filter(a=>a==='enter').length,1);
 const stuck=simulate(['open']);
 assert.match((await stuck.run()).message,/不会重复/);
 assert.equal(stuck.calls.filter(a=>a==='enter').length,1);
});
test('closed, busy, already inside or missing bridge never dispatch entry',async()=>{
 for(const state of ['closed','busy','inside:18','missing','inside:0']){
  const s=simulate([state]);
  const result=await s.run();
  assert.ok(result.message||result.scene===18);
  assert.ok(!s.calls.includes('enter'));
 }
 const fox=simulate(['closed'],'fox');
 assert.match((await fox.run()).message,/尚未开放/);
 assert.deepEqual(fox.calls,['state','query','state']);
});
test('Beijing Thursday: allow entry at 20:10 and wait until 20:20',()=>{
 const at=t=>foxDelay(Date.parse('2026-12-17T'+t+'Z'));
 assert.equal(at('12:09:59'),null);
 assert.equal(at('12:10:00'),600000);
 assert.equal(at('12:19:59.500'),500);
 assert.equal(at('12:20:00'),0);
 assert.equal(at('13:00:00'),null);
 assert.equal(foxDelay(Date.parse('2026-12-18T12:20:00Z')),null);
});
test('context changes and focus loss invalidate an in-flight result',async()=>{
 for(const lose of ['context','focus']){
  let valid=true;
  const readyContexts=new Set([1]);
  const api={async sendCommand(){
   if(lose==='context')readyContexts.add(2);
   else valid=false;
   return {result:{value:'inside:2'}};
  }};
  const call=adapter({readyContexts,api},'beast',()=>assert.ok(valid));
  await assert.rejects(call('state'));
 }
});
test('compiled adapter tracks the checked-in source',()=>{
 const source=require('node:fs').readFileSync(require.resolve('../scripts/activity/EasyBoss.hx'),'utf8').replace(/\r\n/g,'\n');
 const built=require('../app/src/main/boss-adapter.json');
 assert.equal(require('node:crypto').createHash('sha256').update(source).digest('hex'),built.source);
 assert.equal(Buffer.from(built.abc,'base64').readUInt32LE(),0x002e0010);
});
