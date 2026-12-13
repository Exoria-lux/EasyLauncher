'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {diagnostics} = require('../app/src/main/diagnostics');
const {DailyQueue} = require('../app/src/main/daily-queue');
const {prepareReport, shareReport} = require('../app/src/main/error-report');

function snapshot(d = diagnostics()) {
  const values = {flashChoice:'bundled', flashRenderMode:'direct', speedMode:'global',
    gameFrameRate:60, forceGpu:false, softwareRender:false, minimalBattle:false, password:'PRIVATE'};
  return d.report({version:'1.4.4', wine:true, settings:{get:key=>values[key]}, tabs:2,
    metrics:[{name:'PRIVATE', memory:{workingSetSize:4096}}]});
}

test('queue summaries omit free text, unknown task names and account details', () => {
  const d = diagnostics();
  const q = new DailyQueue({});
  q.recordFailure = d.record;
  q.add('https://PRIVATE/ /home/PRIVATE password=PRIVATE','error','team-dungeon');
  d.record('daily', 42, 'PRIVATE');
  d.record('PRIVATE');
  d.record('load','PRIVATE');
  d.record('renderer',-7);
  const {text,url} = prepareReport(snapshot(d));
  assert.match(text,/team-dungeon/);
  assert.match(text,/页面进程退出 \/ -7/);
  assert.doesNotMatch(text+url,/PRIVATE|日常任务失败 .*42/);
  assert.match(prepareReport(snapshot()).text,/未记录/);
});

test('ten recent failures fit the browser link', () => {
  for (const type of ['renderer','daily']) {
    const d = diagnostics();
    for(let i=0;i<11;i++) d.record(type,-2147483648,'weekend-pursuit');
    const content = snapshot(d);
    assert.equal(JSON.parse(content).recentEvents.length,10);
    const {url} = prepareReport(content);
    assert.ok(url.length<=2000,String(url.length));
  }
});

function fixture(response, valid=true) {
  const calls = [];
  const deps = {valid:()=>valid, dialog:{async showMessageBox(win,options){
    calls.push(options);
    return {response};
  }}, clipboard:{writeText:t=>calls.push({copy:t})}, shell:{openExternal:u=>calls.push({open:u})}};
  return {calls,deps};
}
test('cancel and stale windows do not copy or open links',async()=>{
  for(const [response,valid] of [[0,true],[1,false],[2,false],[-1,true]]){
    const {calls,deps} = fixture(response,valid);
    assert.equal(await shareReport(deps,snapshot()),'');
    assert.equal(calls.length,1);
    assert.equal(calls[0].defaultId,0);
    assert.equal(calls[0].cancelId,0);
  }
});
test('copy is offline and browser only gets the previewed form',async()=>{
  const copy = fixture(1);
  assert.match(await shareReport(copy.deps,snapshot()),/已复制/);
  assert.deepEqual(copy.calls.slice(1),[{copy:copy.calls[0].detail}]);
  const {calls,deps} = fixture(2);
  assert.match(await shareReport(deps,snapshot()),/尚未提交/);
  assert.equal(calls.length,2);
  const url = new URL(calls[1].open);
  assert.equal(url.origin+url.pathname,'https://github.com/WizLiang/EasyLauncher/issues/new');
  const {template,version,title,actual} = Object.fromEntries(url.searchParams);
  assert.equal(template,'bug_report.yml');
  assert.equal(version,'1.4.4');
  assert.equal(title+'\n\n'+actual,calls[0].detail);
});
test('clipboard and browser failures offer local alternatives',async()=>{
  const copy = fixture(1);
  copy.deps.clipboard.writeText=()=>{throw Error('PRIVATE');};
  assert.match(await shareReport(copy.deps,snapshot()),/导出/);
  const {deps} = fixture(2);
  for(const openExternal of [()=>false,async()=>{throw Error('PRIVATE');}]){
    deps.shell.openExternal=openExternal;
    assert.match(await shareReport(deps,snapshot()),/复制报告/);
  }
});
