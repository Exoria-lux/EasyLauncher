'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('ninja bridges are packaged ABCs with matching startup calls', () => {
  for (const [key, dir, name] of [
    ['awaken', 'awakening', 'EasyAwaken'],
    ['break-attrs', 'break-attrs', 'EasyBreakAttrs']
  ]) {
    const abc = Buffer.from(require('../app/src/main/' + key + '-bridge.json'), 'base64');
    assert.equal(abc.readUInt32LE(0), 0x002e0010);
    assert.ok(abc.includes(name) && abc.includes('install'));
    const source = fs.readFileSync(path.join(__dirname, '../scripts', dir, name + '.as'), 'utf8');
    assert.ok(source.trimEnd().endsWith(name + '.install();'));
  }
});

test('the legacy screenshot action is absent from the game menu', () => {
  const html = fs.readFileSync(path.join(__dirname, '../app/src/renderer/game.html'), 'utf8');
  assert.doesNotMatch(html, /data-act="awakening"/);
});

// Exercise the actual pure eligibility function, which uses only the
// ECMAScript subset of AS3. Strip type annotations, not the conditions.
function eligibility() {
  const as = fs.readFileSync(path.join(__dirname, '../scripts/awakening/EasyAwaken.as'), 'utf8');
  const source = as.match(/function eligible\([^]*?\n        }/)[0];
  const js = source.replace(/:(Object|String|Number|int|Error)\b/g, '');
  return require('node:vm').runInNewContext('(' + js + ')');
}

test('awakening requires an owned, unlocked ninja below the cap and every material', () => {
  const eligible = eligibility();
  const item = {itemId:11, needNum:3, hasNum:3};
  const awaken = {need_level:20, max_awake_level:9, itemInfoList:[item]};
  const n = {hasNinja:true, id:2, sequence:7, level:20, levelUpgrade:3, awaken};
  assert.ok(eligible(n, {}));
  for (const override of [{level:19}, {levelUpgrade:9}, {hasNinja:false}, {isPackage:true},
    {isOtherPlayer:true}, {awaken:null}, {levelUpgrade:null}, {sequence:null}]) {
    assert.equal(eligible({...n, ...override}, {}), null);
  }
  for (const items of [[], null, [null], [item, {itemId:12, needNum:1, hasNum:0}],
    [{...item, hasNum:undefined}], [{...item, needNum:0}], [item, item]]) {
    assert.equal(eligible({...n, awaken:{...awaken, itemInfoList:items}}, {}), null);
  }
});

test('confirmed consumption limits stale shared inventory and fresh lower counts win', () => {
  const eligible = eligibility();
  const item = {itemId:17, needNum:3, hasNum:8};
  const n = {hasNinja:true, id:1, sequence:1, level:20, levelUpgrade:2,
    awaken:{need_level:20, max_awake_level:9, itemInfoList:[item]}};
  const budget = {};
  const first = eligible(n, budget);
  assert.deepEqual(budget, {});
  assert.equal(first[17], 5);
  const second = eligible({...n, id:2, sequence:2}, first);
  assert.equal(second[17], 2);
  assert.equal(eligible(n, second), null);
  item.hasNum = 1;
  assert.equal(eligible(n, first), null);
});
