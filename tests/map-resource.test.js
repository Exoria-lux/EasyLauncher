'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const mapResource = require('../app/src/main/map-resource');

const CLIENT = 'https://res.huoying.qq.com/NarutoBeta2.04Build302';

function makeBase(structure) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'map-beauty-'));
  for (const [rel, content] of Object.entries(structure)) {
    const file = path.join(base, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return base;
}

test('isMapResource 识别战斗、结界、站街地图并忽略版本参数', () => {
  assert.ok(mapResource.isMapResource(CLIENT + '/assets/battle/scene/30017.jpg?v=123'));
  assert.ok(mapResource.isMapResource(CLIENT + '/assets/battle/enchantment/50000006.jpg'));
  assert.ok(mapResource.isMapResource(CLIENT + '/assets/scene/map/10007/sceneMap.jpg?v=9'));
  assert.ok(mapResource.isMapResource('https://cdnnarutoen-cst.oasgames.com/assets/scene/map/10001/sceneMap.png'));
  assert.equal(mapResource.isMapResource(CLIENT + '/assets/battle/effect/foo.swf'), false);
  assert.equal(mapResource.isMapResource(CLIENT + '/assets/scene/map/10007/alphaMap.png'), false);
  assert.equal(mapResource.isMapResource(CLIENT + '/assets/scene/map/10007/ImgItem/abc.jpg'), false);
});

test('扫描 resources/map-resources：按资源 ID 精确替换优先于随机', () => {
  const base = makeBase({
    'resources/map-resources/enchantment/50000006.png': 'exact-enchantment',
    'resources/map-resources/enchantment/50000009.png': 'other-enchantment'
  });
  const counts = mapResource.initialize(base, () => {});
  assert.equal(counts.enchantment, 2);
  const enabled = () => true;
  const hit = mapResource.patchMapImage(Buffer.from('x'), CLIENT + '/assets/battle/enchantment/50000006.jpg', enabled);
  assert.equal(hit.toString(), 'exact-enchantment');
});

test('分类池为空时回退公共池，站街地图仍可替换', () => {
  const base = makeBase({ 'resources/map-resources/all/a.jpg': 'public-pool' });
  mapResource.initialize(base, () => {});
  const hit = mapResource.patchMapImage(Buffer.from('x'), CLIENT + '/assets/scene/map/10007/sceneMap.jpg', () => true);
  assert.equal(hit.toString(), 'public-pool');
});

test('开关关闭、无素材或非地图资源时放行原图', () => {
  const base = makeBase({ 'resources/map-resources/battle/b.jpg': 'battle-pool' });
  mapResource.initialize(base, () => {});
  const url = CLIENT + '/assets/battle/scene/30017.jpg';
  assert.equal(mapResource.patchMapImage(Buffer.from('x'), url, () => false), null);

  const emptyBase = makeBase({});
  mapResource.initialize(emptyBase, () => {});
  assert.equal(mapResource.patchMapImage(Buffer.from('x'), url, () => true), null);
  assert.equal(mapResource.patchMapImage(Buffer.from('x'), CLIENT + '/assets/battle/effect/foo.swf', () => true), null);
});
