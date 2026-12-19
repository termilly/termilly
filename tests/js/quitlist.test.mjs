// Tests for the list the quit question shows (src/Termilly.Desktop/wwwroot/js/quitlist.js): the terminals quitting
// would stop, under their workspace, each with what it does and a Show button.
// Run with: node --test tests/js/quitlist.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { quitListHtml, quitLead, RUN_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/quitlist.js');

const row = (id, name, workspace, what) => ({ id, badge: '<b></b>', name, workspace, ...what });
const ROWS = [
  row('t1', 'Review the Chat card', 'KidsTube', { state: RUN_STATE.working }),
  row('t2', 'Fix the quit dialog', 'Termilly', { state: RUN_STATE.waits }),
  row('t3', 'Dev server', 'Termilly site', { state: RUN_STATE.command, command: 'node' }),
  row('t4', 'Tests <b>', 'Termilly', { state: RUN_STATE.working }),
];

test('the lead says how many terminals quitting stops', () => {
  assert.equal(quitLead(1), 'Quitting stops this terminal:');
  assert.equal(quitLead(4), 'Quitting stops these 4 terminals:');
});

test('terminals are grouped under their workspace, in the order the workspaces first come', () => {
  const html = quitListHtml(ROWS);
  const order = [...html.matchAll(/qt-group">([^<]+)<|qt-name">([^<]+)</g)].map(m => m[1] ?? m[2]);
  assert.deepEqual(order, ['KidsTube', 'Review the Chat card', 'Termilly', 'Fix the quit dialog', 'Tests &lt;b&gt;', 'Termilly site', 'Dev server']);
});

test('each row says what it does, and its Show button names its terminal', () => {
  const html = quitListHtml(ROWS);
  assert.match(html, /qt-what">Working</);
  assert.match(html, /qt-what qt-waits">Waits for you</);
  assert.match(html, /qt-what"><code>node<\/code></);
  assert.equal((html.match(/data-show="t\d"/g) ?? []).length, 4);
});

test('a terminal in no workspace gets no heading', () => {
  const html = quitListHtml([row('s', 'Scratch', '', { state: RUN_STATE.command, command: 'git' })]);
  assert.doesNotMatch(html, /qt-group/);
});
