// Tests for a run page's bar (src/Termilly.Desktop/wwwroot/js/teamrunbar.js): two rows. The first says what
// the run is and what you can do; the second, where it works and how you look at it.
// Run with: node --test tests/js/teamrunbar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { runBarHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/teamrunbar.js');

const run = (/** @type {any} */ more = {}) => /** @type {any} */ ({
  id: 'r1', name: 'Notification center setting', state: 'running', cost: 1.01, folder: 'D:/Development/termilly',
  teamBranch: 'team/notification-center-setting-5e1a', team: { name: 'Simple team', costLimit: 5 },
  members: [], tasks: [], messages: [], inbox: [], alsoTodo: [], ...more,
});
/** The rows of the bar, as markup. */
const rows = (/** @type {string} */ html) => html.split('<div class="tm-bar-row').slice(1);

test('the first row: the name, the state and cost together, then Pause and Close for now', () => {
  const [first] = rows(runBarHtml(run(), { away: false, plan: false }));
  assert.match(first, /tm-run-name" title="Notification center setting">Notification center setting</);
  assert.match(first, /class="tm-status"[^]*Building[^]*\$1\.01 of \$5/);
  assert.match(first, /Pause[^]*Close for now/);
  assert.doesNotMatch(first, /Simple team|termilly|team\/notification|tm-switch/);
});

test('the second row: team, folder and branch, then Map and Line', () => {
  const [, second] = rows(runBarHtml(run(), { away: false, plan: false }));
  assert.match(second, /Simple team[^]*termilly[^]*team\/notification-center-setting-5e1a[^]*tm-switch[^]*Map[^]*Line/);
});
