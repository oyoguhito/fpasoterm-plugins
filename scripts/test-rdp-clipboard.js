const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the real callback with two identical remote copies separated by a
// change to the local clipboard. The second copy must restore the remote text.
const source = fs.readFileSync(path.join(__dirname, 'rdp-plugin-entry.js'), 'utf8');
const start = source.indexOf('    builder.remoteClipboardChangedCallback(async (content) => {');
const end = source.indexOf('\n    });', start);
assert.ok(start >= 0 && end > start, 'remote clipboard callback exists');
let callback;
let localClipboard = '';
const context = {
  builder: { remoteClipboardChangedCallback: (value) => { callback = value; } },
  clipboardSyncEnabled: true,
  remotePlainText: (content) => content.text,
  api: { writeClipboard: async (text) => { localClipboard = text; }, log: () => {} },
  status: { textContent: '' },
  TextEncoder,
};
vm.runInNewContext(source.slice(start, end + '\n    });'.length), context);
(async () => {
  const content = { text: 'review result', items: () => [] };
  await callback(content);
  assert.equal(localClipboard, 'review result');
  localClipboard = 'different local content';
  await callback(content);
  assert.equal(localClipboard, 'review result');

  // The initial server request must receive an empty format list, including
  // when it arrives before connect() has returned the session object.
  const senderStart = source.indexOf('  let clipboardSyncEnabled = false;');
  const senderEnd = source.indexOf("  clipboardPaste.addEventListener('paste'", senderStart);
  const forceStart = source.indexOf('    builder.forceClipboardUpdateCallback(async () => {');
  const forceEnd = source.indexOf('\n    });', forceStart);
  assert.ok(senderStart >= 0 && senderEnd > senderStart && forceStart >= 0 && forceEnd > forceStart);
  let forceCallback;
  const sent = [];
  class FakeClipboardData {
    constructor() { this.items = []; }
    addText(type, text) { this.items.push([type, text]); }
    free() {}
  }
  const forceContext = vm.createContext({
    builder: { forceClipboardUpdateCallback: (value) => { forceCallback = value; } },
    ClipboardData: FakeClipboardData,
    api: { log: () => {} }, TextEncoder,
    mockSession: { onClipboardPaste: async (value) => { sent.push(value.items.slice()); } },
  });
  vm.runInContext(`let session = null; ${source.slice(senderStart, senderEnd)}\n${source.slice(forceStart, forceEnd + '\n    });'.length)}`, forceContext);
  await forceCallback();
  assert.equal(sent.length, 0);
  assert.equal(vm.runInContext('pendingClipboardInitialization', forceContext), true);
  await vm.runInContext('session = mockSession; clipboardSyncEnabled = true; pendingClipboardInitialization = false; sendLocalClipboard(lastLocalClipboard, false, true)', forceContext);
  assert.deepEqual(sent, [[]]);
  await forceCallback();
  assert.deepEqual(sent, [[], []]);
  await vm.runInContext("lastLocalClipboard = 'local text'; sendLocalClipboard(lastLocalClipboard, false, true)", forceContext);
  assert.deepEqual(sent[2], [['text/plain', 'local text']]);
})().catch((error) => { console.error(error); process.exitCode = 1; });
