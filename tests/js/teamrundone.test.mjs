// Tests for a done run's row in the sidebar (src/Termilly.Desktop/wwwroot/js/teamrundone.js): once its goal looks met
// or you finished it, the row has the green tick and, unfolded, doesn't say no member has started.
// Run with: node --test tests/js/teamrundone.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { runDoneHtml, runMembersHtml, NO_MEMBER_HTML, RUN_DONE_TITLE } = await import('../../src/Termilly.Desktop/wwwroot/js/teamrundone.js');
const { runIsDone } = await import('../../src/Termilly.Desktop/wwwroot/js/teamstate.js');
const { RUN_STATE, TEAM_INBOX } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

const item = (id, kind, over = {}) => ({ id, kind, forYou: true, answer: null, text: '', from: 'orchestrator', task: null, at: '', choices: [], ...over });
const run = (state, inbox = []) => /** @type {any} */ ({ state, inbox });
const ticks = (/** @type {string} */ html) => html.includes('class="tm-done"') && html.includes('<svg') && html.includes(RUN_DONE_TITLE);
const goalMet = () => run(RUN_STATE.running, [item('g1', TEAM_INBOX.goal)]);

test('a run whose goal looks met (Show the summary in Done) is done, with the green tick', () => {
  assert.ok(runIsDone(goalMet()));
  assert.ok(ticks(runDoneHtml(goalMet())));
});

for (const state of [RUN_STATE.finished, RUN_STATE.done]) {
  test(`a ${state} run is done, with the green tick`, () => {
    assert.ok(ticks(runDoneHtml(run(state))));
  });
}

for (const state of [RUN_STATE.planning, RUN_STATE.planReady, RUN_STATE.running, RUN_STATE.paused, RUN_STATE.closed]) {
  test(`a ${state} run with no goal met has no tick, as before`, () => {
    assert.equal(runDoneHtml(run(state)), '');
  });
}

test('a goal answered isn\'t done by itself; the run\'s state then says', () => {
  assert.equal(runDoneHtml(run(RUN_STATE.running, [item('g1', TEAM_INBOX.goal, { answer: 'Finished' })])), '');
});

test('a run whose goal looks met keeps its tick while something else in it is still open for you', () => {
  assert.ok(ticks(runDoneHtml(run(RUN_STATE.running, [item('g1', TEAM_INBOX.goal), item('q1', TEAM_INBOX.question)]))));
});

test('an unfolded done run with no member started says nothing under it', () => {
  assert.equal(runMembersHtml(goalMet(), ''), '');
  assert.equal(runMembersHtml(run(RUN_STATE.finished), ''), '');
});

test('an unfolded run still on with no member started says so, as before', () => {
  assert.equal(runMembersHtml(run(RUN_STATE.running), ''), NO_MEMBER_HTML);
  assert.equal(NO_MEMBER_HTML, '<div class="tab-empty">No member has started</div>');
});

test('started members are listed, done or not', () => {
  assert.equal(runMembersHtml(goalMet(), '<b>m</b>'), '<b>m</b>');
  assert.equal(runMembersHtml(run(RUN_STATE.running), '<b>m</b>'), '<b>m</b>');
});
