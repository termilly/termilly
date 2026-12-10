// Tests for pasting a picture into the Termilly view's prompt box (js/compactpictures.js).
// Run with: node --test tests/js/compactpictures.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

await import('./domstub.mjs');
const { wirePictures, PASTE_SETTLE_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/compactpictures.js');

const listenersOf = () => {
  const on = {};
  return { on, addEventListener: (type, fn) => { on[type] = fn; } };
};

test('Ctrl+V with a picture asks the agent for it only once the paste has let the clipboard go', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const input = listenersOf();
  const el = listenersOf();
  const typed = [];
  wirePictures({ el, input, term: () => null, line: () => '', row: () => '', canSend: () => true,
    type: data => typed.push(data), renumbers: () => false });
  const clipboardData = { items: [{ kind: 'file', type: 'image/png' }], getData: () => '' };
  input.on.paste({ clipboardData, preventDefault() {} });
  assert.equal(typed.length, 0, 'not while the paste still holds the clipboard');
  t.mock.timers.tick(PASTE_SETTLE_MS);
  assert.equal(typed.length, 1);
});

test('removing the only picture leaves the agent\'s line empty: that counts as removed, not as still there', async () => {
  const input = { ...listenersOf(), value: '[Image #1]', focus() {}, dispatchEvent() {} };
  const el = { ...listenersOf(), querySelector: () => null, ownerDocument: { activeElement: null, body: {} } };
  let line = '[Image #1] ';
  let wrote = () => {};
  const term = { onWriteParsed: fn => { wrote = fn; return { dispose() {} }; } };
  wirePictures({ el, input, term: () => term, line: () => line, row: () => line, lineShown: () => true,
    canSend: () => true, type: () => { line = null; }, renumbers: () => true });
  el.on.click({ target: { closest: () => ({ dataset: { n: '1' } }) } });
  await Promise.resolve();
  wrote();
  await new Promise(r => setImmediate(r));
  assert.equal(input.value, '', 'its mark leaves the box, as it does once removed');
});
