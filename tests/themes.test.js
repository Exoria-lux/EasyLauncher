'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const THEMES = require('../app/src/main/themes');
const { normalize } = require('../app/src/main/settings');
const root = path.resolve(__dirname, '..');

const ids = Object.keys(THEMES);
const luminance = hex => {
  const channels = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

test('every theme carries the same palette fields and a valid scheme', () => {
  const expected = Object.keys(THEMES.light).sort();
  for (const id of ids) {
    assert.deepEqual(Object.keys(THEMES[id]).sort(), expected, id);
    assert.ok(['light', 'dark'].includes(THEMES[id].scheme), id + ' scheme');
    assert.match(THEMES[id].onAccent, /^#[0-9a-f]{6}$/i, id + ' onAccent');
    for (const [key, value] of Object.entries(THEMES[id])) {
      if (key === 'name' || key === 'scheme') continue;
      assert.match(value, /^#[0-9a-f]{6}$/i, id + ' ' + key);
    }
  }
  assert.equal(new Set(ids.map(id => THEMES[id].name)).size, ids.length);
});

test('the theme setting accepts every palette and rejects unknown ids', () => {
  for (const id of ids) assert.equal(normalize('theme', id), id);
  assert.throws(() => normalize('theme', 'blue-gold'));
  assert.equal(normalize('theme', 'black-gold'), 'black-gold');
});

test('black-gold is a black surface drawn with dark-gold lines', () => {
  const theme = THEMES['black-gold'];
  assert.equal(theme.scheme, 'dark');
  assert.equal(theme.bg, '#000000');
  assert.equal(theme.winBg, '#000000');
  assert.equal(theme.toolbarBg1, '#000000');
  assert.equal(theme.toolbarBg2, '#000000');
  for (const key of ['accent', 'toolbarBorder', 'toolbarBtnBorder', 'toolbarSep']) {
    const [red, green, blue] = [1, 3, 5].map(at => parseInt(theme[key].slice(at, at + 2), 16));
    assert.ok(red > green && green > blue, key + ' should be gold, got ' + theme[key]);
  }
  assert.ok(contrast(theme.text, theme.bg) > 7, 'body text contrast');
  assert.ok(contrast(theme.sub, theme.bg) > 4.5, 'secondary text contrast');
  assert.ok(contrast(theme.accent, theme.bg) > 4.5, 'accent contrast');
  assert.ok(contrast(theme.onAccent, theme.accent) > 4.5, 'text on accent contrast');
});

test('the black-gold values repeated in ui-common.css match themes.js', () => {
  const css = fs.readFileSync(path.join(root, 'app/src/renderer/ui-common.css'), 'utf8');
  const block = /\[data-theme=black-gold\] \{([^}]*)\}/.exec(css);
  assert.ok(block, 'ui-common.css has a black-gold fallback block');
  const values = Object.fromEntries([...block[1].matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map(match => [match[1], match[2].toLowerCase()]));
  const theme = THEMES['black-gold'];
  assert.equal(values['on-accent'], theme.onAccent.toLowerCase());
  assert.equal(values['accent-hover'], theme.accentHover.toLowerCase());
  assert.equal(values.selection, theme.selection.toLowerCase());
  assert.equal(values.online, theme.online.toLowerCase());
  assert.equal(values['switch-off'], theme.switchOff.toLowerCase());
  assert.equal(values.surface, theme.bg.toLowerCase());
});
