// Tests for how a row in the notification center reads (src/Termilly.Desktop/wwwroot/js/inboxrows.js noteEntry):
// a new one is bold, even one that finished while the user was looking, until it's clicked.
// Run with: node --test tests/js/inboxbold.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load: every element is a stand-in that takes any call.
/** @returns {any} */
const stub = () => new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : stub()),
  apply: () => stub(),
  set: () => true,
});
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: stub(), body: stub(), addEventListener() {}, querySelector: stub, querySelectorAll: () => [], getElementById: stub, createElement: stub });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
globalThis.matchMedia = stub;
globalThis.devicePixelRatio = 1;
// Fake timers: the modules' own intervals don't keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const { noteEntry } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxrows.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');

const ctx = /** @type {any} */ ({ tabOf: () => ({ id: 't1', title: 'Agent' }), replyOpen: () => false, restoreAsking: () => false, teamExtra: () => '' });
const note = (extra = {}) => /** @type {any} */ ({ key: 'k1', tabId: 't1', status: STATUS.done, detail: 'Done', at: 0, seen: false, ...extra });
const bold = entry => entry.html.includes('inbox-item unread');

test('a new finish is bold', () => assert.ok(bold(noteEntry(note(), ctx))));

test('a finish the user watched happen is bold until clicked', () => {
  assert.ok(bold(noteEntry(note({ seen: true, watched: true }), ctx)));
  assert.ok(!bold(noteEntry(note({ seen: true, watched: true, opened: true }), ctx)));
});

test('a clicked finish is not bold', () => assert.ok(!bold(noteEntry(note({ seen: true, opened: true }), ctx))));
