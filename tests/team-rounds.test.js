'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {TeamDungeon,options,ROUNDS_DONE}=require('../app/src/main/team-dungeon');
const catalog=require('../app/src/shared/daily-tasks');

async function simulate(rounds,today=0,failed=false){
  const task=new TeamDungeon({},()=>[],()=>{},{now:()=>0,setTimeout(){},clearTimeout(){}});
  let entered=0;
  task.call=async action=>{
    if(action==='enter')entered++;
    if(action==='state')return {status:'ok',command:'ok',available:true,today,week:0,friendship:0,
      failed:failed && task.phase==='enter'?'战败':null,rewardDone:task.phase==='enter'};
    return {status:'ok'};
  };
  await task.start(catalog.normalize('team-dungeon',{formation:1,rounds}));
  for(let i=0;i<32 && task.active;i++)await task.tick();
  return [entered,task.completed,task.summary];
}
test('fixed team rounds include ordinary runs and tolerate exhausted daily and weekly quotas', async()=>{
  assert.deepEqual(await simulate(5),[5,5,ROUNDS_DONE]);
  assert.deepEqual(await simulate(2,3),[2,2,ROUNDS_DONE]);
  assert.deepEqual(await simulate(5,0,true),[1,0,'战败']);
});
test('existing plans keep quota checks and reject invalid round counts',async()=>{
  assert.deepEqual(await simulate(undefined),[0,0,'奖励次数已用完']);
  assert.deepEqual(await simulate(0,1),[1,1,'奖励次数未减少，已停止，请检查本次领奖结果']);
  for(const rounds of [-1,11,1.5,'5',null]){
    assert.throws(()=>catalog.normalize('team-dungeon',{rounds}));
    assert.throws(()=>options({...catalog.get('team-dungeon').defaults,rounds}));
  }
});

test('fixed count reaches the Flash bridge on both start and enter',async()=>{
  const vm=require('node:vm');
  const sent=[];
  const movie={easyTeamDungeon(action,json){
    sent.push([action,JSON.parse(json).rounds]);
    return JSON.stringify({status:'ok'});
  }};
  const document={querySelectorAll:()=>[movie]};
  const api={sendCommand:async(_,params)=>({result:{value:vm.runInNewContext(params.expression,{document})}})};
  const task=new TeamDungeon(api,()=>[1],()=>{});
  for(const rounds of [5,undefined]){
    task.options=options({formation:2,dungeon:'兄弟诀别',difficulty:3,rounds});
    await task.call('start');
    await task.call('enter');
  }
  assert.deepEqual(sent,[['start',5],['enter',5],['start',0],['enter',0]]);
});

const {fixedRoundBridge}=require('../app/src/main/team-rounds-bridge');
test('unrecognized team bridge is untouched',()=>{
  const unknown=Buffer.alloc(13630);
  assert.equal(fixedRoundBridge(unknown),unknown);
});

// The original launcher binary is local only. Release checks can pass its path.
const bridgePath=process.env.EASY_TEAM_BRIDGE || require('node:path').join(__dirname,'../app/src/flash/team-dungeon.abc');
if(process.env.EASY_TEAM_BRIDGE || require('node:fs').existsSync(bridgePath)){
  test('1.4.1 fixed rounds branch skips exactly the quota check',()=>{
    const original=require('node:fs').readFileSync(bridgePath);
    const copy=Buffer.from(original);
    const patched=fixedRoundBridge(original);
    assert.deepEqual(original,copy);
    assert.equal(require('node:crypto').createHash('sha256').update(patched).digest('hex'),
      'bd5ff7d97b4a71f8ce90758bc93c1992e80e8bea86015d4343fc45f067b17c67');
    const guard=13117;
    assert.equal(patched.subarray(guard,guard+8).toString('hex'),'600a66d101240017');
    const target=guard+11+patched.readIntLE(guard+8,3);
    assert.deepEqual(patched.subarray(guard+11,target),original.subarray(13106,13178));
    assert.equal(patched.subarray(target,target+5).toString('hex'),'5e0c26610c');
    assert.equal(fixedRoundBridge(patched),patched);
  });
}
