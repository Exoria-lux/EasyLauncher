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
