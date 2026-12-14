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
  teamBranch: 'team/notification-center-setting-5e1a', team: { name: 'Simple team', costLimit: 5, asks: { plan: true, land: true, goal: true } },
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

test('Cancel run is in the bar while the run builds or is paused, between Pause and Close for now', () => {
  for (const state of ['running', 'paused']) {
    const [first] = rows(runBarHtml(run({ state }), { away: false, plan: false }));
    assert.match(first, /(Pause|Go on)<\/button><button class="btn" data-tm="cancelRun">Cancel run<\/button>[^]*Close for now/, state);
  }
});

test('no Cancel run while the plan is made (Abort is there), while it waits, or once the run is closed or over', () => {
  for (const state of ['planning', 'planReady', 'closed', 'finished', 'done']) {
    assert.doesNotMatch(runBarHtml(run({ state }), { away: false, plan: false }), /Cancel run/, state);
  }
});

test('Auto accept is between what needs you and Pause, off until you turn it on', () => {
  const inbox = [{ id: 'i1', kind: 'question', forYou: true, answer: null }];
  const [first] = rows(runBarHtml(run({ inbox }), { away: false, plan: false }));
  assert.match(first, /1 needs you[^]*role="switch" aria-checked="false" data-tm="autoAccept"[^]*Auto accept[^]*Pause/);
  assert.match(runBarHtml(run({ autoAccept: true }), { away: true, plan: false }), /aria-checked="true" data-tm="noAutoAccept"/);
  assert.doesNotMatch(runBarHtml(run({ state: 'planning' }), { away: false, plan: false }), /Auto accept/);
});

test('the second row: team, folder and branch, then Map and Line', () => {
  const [, second] = rows(runBarHtml(run(), { away: false, plan: false }));
  assert.match(second, /Simple team[^]*termilly[^]*team\/notification-center-setting-5e1a[^]*tm-switch[^]*Map[^]*Line/);
});

test('the bar shows the whole title, in its tooltip too; the name when there is no title', () => {
  const title = 'Notification center setting, <and> all the rest of a long title';
  const [first] = rows(runBarHtml(run({ title }), { away: false, plan: false }));
  const said = title.replace('<', '&lt;').replace('>', '&gt;');
  assert.ok(first.includes(`tm-run-name" title="${said}">${said}</span>`));
  assert.match(runBarHtml(run({ title: ' ' }), { away: false, plan: false }), /tm-run-name" title="Notification center setting">Notification center setting</);
});
