'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {Gvg,windowAt}=require('../app/src/main/gvg');
const {Activities,validate}=require('../app/src/main/timed-activities');
const start=Date.parse('2026-12-13T11:00:00Z');

function fixture(mode='both') {
  const events=[];
  let now=start,delay=0;
  const clock={now:()=>now,setTimeout(fn,ms){delay=ms;},clearTimeout(){}};
  const c={hasAuthenticatedPlayer:()=>true,readyContexts:new Set([7]),api:{}};
  const g=new Gvg(c,mode,clock);
  async function step(...replies) {
    now+=delay;
    const movie={easyGvg(action,id,kind){
      events.push({action,id,kind});
      const result=replies.shift();
      return typeof result==='function'?result():result;
    }};
    c.api.sendCommand=async(_,params)=>({result:{value:await vm.runInNewContext(params.expression,
      {document:{querySelectorAll:()=>[movie]}})}});
    await g.tick();
    assert.equal(replies.length,0);
  }
  return {events,c,g,step};
}
test('Beijing 19–23 only, role preferences opt in independently of existing reminders',()=>{
  assert.equal(windowAt(start-1).active,false);
  assert.equal(windowAt(start).active,true);
  assert.equal(windowAt(start+14400000).active,false);
  const a=new Activities('',()=>false),c={fairyActivity:{stop(){}},updateFairyActivity(){}};
  const old=validate({...a.read('a'),war:'19:30'});
  assert.equal(old.autoWar,false);
  assert.throws(()=>validate({...old,autoCross:'true'}),/忍战/);
  a.bind(c,'a');
  const b=a.bindings.get(c);
  a.apply(c,b,{...old,autoCross:true});
  const first=b.gvg;
  a.bind(c,'b');
  assert.equal(first.stopped,true);
  assert.equal(a.bindings.get(c).gvg,undefined);
  a.release(c);
});
test('prefer eligible cross, retry unconfirmed entry and only deduplicate confirmed rounds',async()=>{
  const {step,events}=fixture();
  await step('pending');
  await step('ready:1:11','sent');
  assert.equal(events[2].kind,'cross');
  assert.equal(events[2].id,events[0].id);
  await step('pending');
  await step('ready:1:11');
  await step('pending');
  await step('ready:1:11');
  await step('pending');
  await step('ready:1:11','sent');
  await step('inside:cross');
  await step('pending');
  await step('ready:1:11');
  await step('pending');
  await step('ready:2:10','sent');
  assert.deepEqual(events.filter(e=>e.action==='enter').map(e=>e.kind),['cross','cross','war']);
});
test('no entry for wrong mode, ambiguous contexts, stale polls, or unknown states',async()=>{
  for(const mode of ['war','cross']){
    const {step,events,c,g}=fixture(mode);
    c.readyContexts.add(9);
    await step();
    c.readyContexts.delete(9);
    await step('busy');
    await step('pending');
    await step(mode==='war'?'ready:1:01':'ready:1:10');
    await step('pending');
    await step('ready:invalid:11');
    await step('pending');
    await step(()=>{g.stop();return 'ready:2:11';});
    assert.ok(!events.some(e=>e.action==='enter'));
  }
});
test('bridge compiled for AVM2 contains the narrow callback and game commands',()=>{
  const abc=Buffer.from(require('../app/src/main/gvg-bridge.json'),'base64');
  assert.equal(abc.readUInt16LE(2),46);
  for(const name of ['easyGvg','RequestGvgInfoCommand','OpenGvgPanelCommand','RequestMixGvgEnterCommand'])
    assert.ok(abc.includes(name));
});
