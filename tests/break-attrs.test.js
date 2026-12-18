/* eslint-env browser */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const HOSTS = ['game.huoying.qq.com'];

function withDom(movie, run) {
  const prev = { window: global.window, location: global.location, document: global.document };
  global.window = {};
  global.location = { hostname: 'game.huoying.qq.com', href: 'https://game.huoying.qq.com/' };
  global.document = { querySelectorAll: () => [movie] };
  try { return run(); } finally {
    global.window = prev.window;
    global.location = prev.location;
    global.document = prev.document;
  }
}

const { applyVisibility } = require('../app/src/main/player-visibility');

test('突破属性开关按参数调用回调并正常落定', () => {
  const calls = [];
  const movie = {
    easyVisibilityReady: () => 'EasyLauncher.visibility.1',
    easyVisibilityRead: () => '{"status":"ready"}',
    easyBreakAttrs: value => { calls.push(value); return true; },
  };
  withDom(movie, () => {
    const on = applyVisibility(HOSTS, false, true, true, true, 0, false, false, true);
    assert.deepEqual(calls, [true]);
    assert.ok(on.includes('visibility-settled'));
    const off = applyVisibility(HOSTS, false, true, true, true, 0, false, false, false);
    assert.deepEqual(calls, [true, false]);
    assert.ok(off.includes('visibility-settled'));
  });
});

test('缺少突破属性回调时不影响其它功能落定', () => {
  const movie = {
    easyVisibilityReady: () => 'EasyLauncher.visibility.1',
    easyVisibilityRead: () => '{"status":"ready"}',
  };
  withDom(movie, () => {
    const results = applyVisibility(HOSTS, false, true, true, true, 0, false, false, true);
    assert.ok(results.includes('visibility-settled'));
  });
});

test('突破属性回调未确认时不会标记落定', () => {
  const movie = {
    easyVisibilityReady: () => 'EasyLauncher.visibility.1',
    easyVisibilityRead: () => '{"status":"ready"}',
    easyBreakAttrs: () => false,
  };
  withDom(movie, () => {
    const results = applyVisibility(HOSTS, false, true, true, true, 0, false, false, true);
    assert.ok(!results.includes('visibility-settled'));
  });
});