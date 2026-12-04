// Tests for what a click on a row in the notification center opens (src/Termilly.Desktop/wwwroot/js/inboxrows.js
// opensHtml): a terminal's row its terminal, finished or not; a run's finish its Summary, other run rows its page.
// Run with: node --test tests/js/inboxfinished.test.mjs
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

const { opensHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxrows.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');
const { TEAM_OPEN, TEAM_SUMMARY } = await import('../../src/Termilly.Desktop/wwwroot/js/teamevents.js');

const TAB = /** @type {any} */ ({ id: 't1' });
const note = (status, extra = {}) => /** @type {any} */ ({ key: 'k1', tabId: 't1', status, detail: '', at: 0, seen: false, ...extra });
const team = { run: 'r1', runName: 'Run', who: 'Builder' };

test('a finished terminal row goes to its terminal', () => {
  assert.equal(opensHtml(note(STATUS.done), TAB), ' data-tab="t1"');
});

test('a finished row opens nothing once its terminal is gone', () => {
  assert.equal(opensHtml(note(STATUS.done), null), '');
});

test('an error row still goes to its terminal', () => {
  assert.equal(opensHtml(note(STATUS.error), TAB), ' data-tab="t1"');
  assert.equal(opensHtml(note(STATUS.error), null), '');
});

test("a run's finished row opens its Summary", () => {
  assert.equal(opensHtml(note(STATUS.done, { team }), null), ` data-team-act="${TEAM_SUMMARY}" data-team-run="r1"`);
});

test("a run's error row still opens its page", () => {
  assert.equal(opensHtml(note(STATUS.error, { team }), null), ` data-team-act="${TEAM_OPEN}" data-team-run="r1"`);
});
