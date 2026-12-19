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
})().catch((error) => { console.error(error); process.exitCode = 1; });
