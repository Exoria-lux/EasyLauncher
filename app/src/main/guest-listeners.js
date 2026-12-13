'use strict';

// Electron invalidates WebContents.session before emitting "destroyed".
// Detach from the original emitter, even when other tabs share it.
function listenUntilDestroyed(guest, emitter, event, listener) {
  emitter.on(event, listener);
  guest.once('destroyed', () => emitter.removeListener(event, listener));
}
module.exports = {listenUntilDestroyed};
