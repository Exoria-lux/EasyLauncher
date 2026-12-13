'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {listenUntilDestroyed} = require('../app/src/main/guest-listeners');

test('tab destruction never reads a dead session or removes another tab’s listener', () => {
  const events = new EventEmitter();
  function tab() {
    const guest = new EventEmitter();
    let closed = false, calls = 0;
    Object.defineProperty(guest, 'session', {get() {
      if (closed) throw Error('Object has been destroyed');
      return {cookies: events};
    }});
    listenUntilDestroyed(guest, guest.session.cookies, 'changed', () => calls++);
    return {calls: () => calls, close() { closed = true; guest.emit('destroyed'); }};
  }
  const a = tab(), b = tab();
  events.emit('changed');
  a.close();
  events.emit('changed');
  assert.deepEqual([a.calls(), b.calls()], [1, 2]);
  b.close();
  assert.equal(events.listenerCount('changed'), 0);
});
