// Tests for what a click on a finished row in the notification center opens (src/Termilly.Desktop/wwwroot/js/inboxrows.js
// opensHtml, js/inboxfinished.js): a terminal's finish its last reply in a dialog, a run's finish its Summary; other
// rows still go to their terminal or run.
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
const { finishedHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxfinished.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');
const { TEAM_OPEN, TEAM_SUMMARY } = await import('../../src/Termilly.Desktop/wwwroot/js/teamevents.js');

const TAB = /** @type {any} */ ({ id: 't1' });
const note = (status, extra = {}) => /** @type {any} */ ({ key: 'k1', tabId: 't1', status, detail: '', at: 0, seen: false, ...extra });
const team = { run: 'r1', runName: 'Run', who: 'Builder' };

test('a finished terminal row opens its reply, not its terminal', () => {
  const html = opensHtml(note(STATUS.done), TAB);
  assert.match(html, /data-finished="k1"/);
  assert.doesNotMatch(html, /data-tab=/);
});

test('a finished row opens its reply even once its terminal is gone', () => {
  assert.match(opensHtml(note(STATUS.done), null), /data-finished="k1"/);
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

test('the dialog shows who finished and the reply as markdown', () => {
  const html = finishedHtml('<api>', 'All **done**', true);
  assert.match(html, /&lt;api&gt; finished/);
  assert.match(html, /<strong>done<\/strong>/);
  assert.match(html, /data-ok autofocus>Go to terminal/);
});

test('with its terminal gone the dialog only closes', () => {
  const html = finishedHtml('api', 'All done', false);
  assert.doesNotMatch(html, /Go to terminal/);
  assert.match(html, /data-cancel autofocus>Close/);
});
