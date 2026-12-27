// Tests for a run page's bar (src/Termilly.Desktop/wwwroot/js/teamrunbar.js): one row. What the run is and where
// it works, how it's doing, and what you can do.
// Run with: node --test tests/js/teamrunbar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { runBarHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/teamrunbar.js');

const run = (/** @type {any} */ more = {}) => /** @type {any} */ ({
  id: 'r1', name: 'Notification center setting', state: 'running', cost: 1.01, folder: 'D:/Development/termilly',
  teamBranch: 'team/notification-center-setting-5e1a', team: { name: 'Simple team', costLimit: 5, asks: { plan: true, land: true, goal: true } },
  members: [], tasks: [], messages: [], inbox: [], alsoTodo: [], ...more,
});
/** The rows of the bar, as markup. */
const rows = (/** @type {string} */ html) => html.split('<div class="tm-bar-row').slice(1);

test('the bar: the name over team, folder and branch, the state and cost together, then Pause and Close for now', () => {
  const [first, more] = rows(runBarHtml(run(), { away: false }));
  assert.equal(more, undefined, 'one row');
  assert.match(first, /tm-run-name" title="Notification center setting">Notification center setting<[^]*tm-meta[^]*Simple team[^]*termilly[^]*team\/notification-center-setting-5e1a[^]*class="tm-status"[^]*Building[^]*\$1\.01 of \$5[^]*Pause[^]*Close for now/);
  assert.doesNotMatch(first, /tm-switch/, 'Map and Line are over the view');
});

test('Auto accept is between what needs you and Pause, off until you turn it on', () => {
  const inbox = [{ id: 'i1', kind: 'question', forYou: true, answer: null }];
  const [first] = rows(runBarHtml(run({ inbox }), { away: false }));
  assert.match(first, /1 needs you[^]*role="switch" aria-checked="false" data-tm="autoAccept"[^]*Auto accept[^]*Pause/);
  assert.match(runBarHtml(run({ autoAccept: true }), { away: true }), /aria-checked="true" data-tm="noAutoAccept"/);
  assert.doesNotMatch(runBarHtml(run({ state: 'planning' }), { away: false }), /Auto accept/);
});

test('the bar shows the whole title, in its tooltip too; the name when there is no title', () => {
  const title = 'Notification center setting, <and> all the rest of a long title';
  const [first] = rows(runBarHtml(run({ title }), { away: false }));
  const said = title.replace('<', '&lt;').replace('>', '&gt;');
  assert.ok(first.includes(`tm-run-name" title="${said}">${said}</span>`));
  assert.match(runBarHtml(run({ title: ' ' }), { away: false }), /tm-run-name" title="Notification center setting">Notification center setting</);
});
