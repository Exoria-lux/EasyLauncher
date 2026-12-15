'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createCombatPowerLog, characterKey } = require('../app/src/main/combat-power-log');
const { PlayerVisibility, applyVisibility } = require('../app/src/main/player-visibility');

const DAY = 20370;
const KEY = '123456789-17区';
const DATE = new Date(DAY * 86400000).toISOString().slice(0, 10);

function event(day, delta, total, power = 100000 + total) {
  return { kind: 'gain', delta, power, total, day, time: '12:00:00' };
}
function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'easy-combat-power-'));
}

test('characterKey combines a normalised QQ number with the game zone', () => {
  const base = 'https://game.huoying.qq.com/main.html';
  assert.equal(characterKey('o123456789', base + '?sServerID=17'), KEY);
  assert.equal(characterKey('123456789', base + '?zone_id=2'), '123456789-2区');
  assert.equal(characterKey('123456789', 'https://example.com/main.html?sServerID=17'), '');
  assert.equal(characterKey('abc', base + '?sServerID=17'), '');
  assert.equal(characterKey('123456789', base), '');
});

test('same-day changes append and the 05:00 rollover replaces the log', () => {
  const root = tempRoot();
  const logs = [];
  const log = createCombatPowerLog(root, message => logs.push(message));
  log.record(KEY, event(DAY, 1200, 1200, 1001200));
  log.record(KEY, event(DAY, -300, 900, 1000900));
  const directory = path.join(root, '战力增幅');
  const state = JSON.parse(fs.readFileSync(path.join(directory, KEY + '.json'), 'utf8'));
  assert.deepEqual(state, { day: DAY, date: DATE, total: 900 });
  const file = path.join(directory, KEY + '.log');
  let lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  assert.match(lines[0], /每日 05:00 换日/);
  assert.equal(lines.length, 3);
  assert.match(lines[1], /\+1200\t战力 1001200\t本次 \+1200$/);
  assert.match(lines[2], /-300\t战力 1000900\t本次 \+900$/);

  log.record(KEY, event(DAY + 1, 800, 800, 1001700));
  lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  assert.equal(lines.length, 2);
  assert.match(lines[0], new RegExp(new Date((DAY + 1) * 86400000).toISOString().slice(0, 10)));
  assert.match(lines[1], /\+800\t战力 1001700\t本次 \+800$/);

  // A delayed event from an older game day must not overwrite the newer log.
  log.record(KEY, event(DAY, 50, 50, 1000050));
  assert.deepEqual(fs.readFileSync(file, 'utf8'), lines.join('\n') + '\n');
  assert.deepEqual(logs, []);
});

test('duplicate power across tabs is ignored per character until power changes or the day rolls over', () => {
  const root = tempRoot();
  const log = createCombatPowerLog(root, assert.fail);
  const other = '123456789-18区';
  const lines = key => fs.readFileSync(path.join(root, '战力增幅', key + '.log'), 'utf8').trim().split('\n').slice(1);
  log.record(KEY, event(DAY, 100, 100));
  log.record(other, event(DAY, 100, 100));
  log.record(KEY, event(DAY, 50, 50, 100100));
  assert.equal(lines(other).length, 1);
  assert.equal(lines(KEY).length, 1);
  assert.match(lines(KEY)[0], /本次 \+100$/);
  log.record(KEY, event(DAY, -100, 0));
  log.record(KEY, event(DAY, 100, 100));
  assert.equal(lines(KEY).length, 3);
  log.record(KEY, event(DAY + 1, 50, 50, 100100));
  assert.equal(lines(KEY).length, 1);
  assert.match(lines(KEY)[0], /本次 \+50$/);
});

test('invalid events are ignored and cannot create files', () => {
  const root = tempRoot();
  const logs = [];
  const log = createCombatPowerLog(root, message => logs.push(message));
  const values = [null, {}, { ...event(DAY, 100, 100), day: 0 }, { ...event(DAY, 100, 100), day: DAY + 0.5 },
    { ...event(DAY, 100, 100), power: 0 }, { ...event(DAY, 100, 100), total: '100' },
    { ...event(DAY, 100, 100), delta: 1.5 }, { ...event(DAY, 100, 100), time: 3 }];
  for (const value of values) log.record(KEY, value);
  assert.equal(fs.existsSync(path.join(root, '战力增幅')), false);
  assert.deepEqual(logs, []);
});

test('write failures are reported instead of thrown', () => {
  const root = tempRoot();
  fs.writeFileSync(path.join(root, '战力增幅'), 'blocked');
  const logs = [];
  const log = createCombatPowerLog(root, message => logs.push(message));
  assert.doesNotThrow(() => log.record(KEY, event(DAY, 100, 100)));
  assert.ok(logs.some(message => /写入记录失败/.test(message)));
});

test('a failed day header is retried instead of appending to the old log', () => {
  const root = tempRoot();
  const directory = path.join(root, '战力增幅');
  fs.mkdirSync(directory);
  const file = path.join(directory, KEY + '.log');
  fs.mkdirSync(file);
  const logs = [];
  const log = createCombatPowerLog(root, message => logs.push(message));
  log.record(KEY, event(DAY, 100, 100));
  assert.ok(logs.length > 0);
  fs.rmdirSync(file);
  log.record(KEY, event(DAY, 100, 100));
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /每日 05:00 换日/);
});

test('combat power binding forwards gains only for a known character', () => {
  const gains = [];
  const logs = [];
  const target = {
    log: message => logs.push(message),
    combatPowerKey: (uin, url) => characterKey(uin, url),
    combatPowerKeys: new Map(),
    combatPowerOwners: new Map(),
    combatPowerRate: new Map(),
    combatPowerWarned: false,
    onCombatPowerGain: (key, value) => gains.push([key, value])
  };
  const call = (payload, executionContextId = 1) => PlayerVisibility.prototype.onCombatPower.call(target, { executionContextId, payload });
  call(JSON.stringify({ kind: 'hello', uin: '123456789', url: 'https://game.huoying.qq.com/main.html?sServerID=17' }));
  call(JSON.stringify(event(DAY, 50, 50)));
  call(JSON.stringify({ kind: 'reset', day: DAY + 1 }));
  call(JSON.stringify(event(DAY + 1, 10, 10, 100010)));
  call('{bad');
  call('x'.repeat(9000));
  call(JSON.stringify({ kind: 'probe', text: 'battlePower=1\nfake line' }));
  assert.equal(target.combatPowerKeys.get(1), KEY);
  assert.deepEqual(gains, [[KEY, event(DAY, 50, 50)], [KEY, event(DAY + 1, 10, 10, 100010)]]);
  assert.match(logs.join('\n'), /已进入新的游戏日/);
  assert.ok(logs.some(message => /battlePower=1 fake line/.test(message)));
  assert.ok(logs.every(message => !/[\r\n]/.test(message)));

  // A second tab watching the same character must not double-record its gains.
  call(JSON.stringify({ kind: 'hello', uin: '123456789', url: 'https://game.huoying.qq.com/main.html?sServerID=17' }), 2);
  call(JSON.stringify(event(DAY + 1, 5, 15, 100015)), 2);
  assert.equal(gains.length, 2);
  PlayerVisibility.prototype.clearCombatPowerContext.call(target, 1);
  call(JSON.stringify(event(DAY + 1, 5, 15, 100015)), 2);
  assert.equal(gains.length, 3);

  // Flooding the binding is bounded per context.
  for (let i = 0; i < 10; i++) call(JSON.stringify(event(DAY + 1, 1, 16 + i, 100016 + i)), 2);
  assert.ok(gains.length - 3 <= 4);

  // An identity that cannot be mapped must clear the previous key of that context.
  call(JSON.stringify({ kind: 'hello', uin: '', url: '' }), 2);
  assert.equal(target.combatPowerKeys.has(2), false);
});

test('confirming a login resets the combat power ledger on the bridge', () => {
  const calls = [];
  PlayerVisibility.prototype.confirmLogin.call({
    loginConfirmed: false,
    stopped: false,
    festivalGiftsEnabled: () => false,
    festivalGifts: { start() {} },
    resetCombatPowerBridge: () => calls.push('reset'),
    updateOnlineGifts: () => {},
    updateFairyActivity: () => {},
    revision: 0,
    startPolling: () => {}
  });
  assert.deepEqual(calls, ['reset']);
});

test('disabling combat change details stops the Flash bridge and re-enabling watches again', () => {
  const saved = { window: global.window, document: global.document, location: global.location };
  const actions = [];
  const movie = {
    easyVisibilityReady: () => 'EasyLauncher.visibility.1',
    easyCombatChangeDetails: () => true,
    easyCombatPower: action => { actions.push(action); return 'ok'; },
    easySkillTooltipScroll: () => true,
    easyFragmentDetails: () => true,
    easyVisibilityRead: () => '{"status":"ready"}'
  };
  global.window = {};
  global.document = { querySelectorAll: () => [movie] };
  global.location = { hostname: 'game.huoying.qq.com', href: 'https://game.huoying.qq.com/main.html?sServerID=17' };
  try {
    applyVisibility(['game.huoying.qq.com'], false, true, true, true, 0, false, false);
    assert.deepEqual(actions, []);
    applyVisibility(['game.huoying.qq.com'], false, true, true, true);
    applyVisibility(['game.huoying.qq.com'], false, true, true, true);
    assert.deepEqual(actions, ['watch']);
    applyVisibility(['game.huoying.qq.com'], false, true, true, false);
    assert.deepEqual(actions, ['watch', 'stop']);
    assert.equal(global.window.__easyLauncherVisibility1.combatPower, null);
    applyVisibility(['game.huoying.qq.com'], false, true, true, true);
    assert.deepEqual(actions, ['watch', 'stop', 'watch']);
    applyVisibility(['game.huoying.qq.com'], false, true, true, true, 0, false, false);
    assert.deepEqual(actions, ['watch', 'stop', 'watch', 'stop']);
  } finally {
    global.window = saved.window;
    global.document = saved.document;
    global.location = saved.location;
  }
});
