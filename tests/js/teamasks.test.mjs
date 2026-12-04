// Tests for what a team run asks of you (src/Termilly.Desktop/wwwroot/js/teamstate.js): what blocks it counts as Needs
// you; a run whose goal looks done waits only for Finish the run, so it's done, not something that needs you.
// Run with: node --test tests/js/teamasks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { asksOf, goalAsk } = await import('../../src/Termilly.Desktop/wwwroot/js/teamstate.js');

const item = (id, kind, over = {}) => ({ id, kind, forYou: true, answer: null, text: '', from: 'orchestrator', task: null, at: '', choices: [], ...over });
const run = inbox => /** @type {any} */ ({ inbox });

test('a goal that looks done isn\'t one of the asks; what blocks the run is', () => {
  const r = run([item('q1', 'question'), item('g1', 'goal'), item('l1', 'land')]);
  assert.deepEqual(asksOf(r).map(i => i.id), ['q1', 'l1']);
  assert.equal(goalAsk(r)?.id, 'g1');
});

test('a goal answered (the run finished) or not for you is no goal waiting', () => {
  assert.equal(goalAsk(run([item('g1', 'goal', { answer: 'Finished' })])), null);
  assert.equal(goalAsk(run([item('g1', 'goal', { forYou: false })])), null);
});
