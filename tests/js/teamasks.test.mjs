// Tests for what a team run asks of you (src/Termilly.Desktop/wwwroot/js/teamstate.js): what blocks it counts as Needs
// you; a run whose goal looks done waits only for Finish the run, so it's done, not something that needs you; a plan
// approved here waits on you no more while the host starts the run.
// Run with: node --test tests/js/teamasks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** What the page sent the host, and how the host's messages come in. */
const sent = [];
let fromHost = (/** @type {string} */ _text) => {};
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: {
  receiveMessage(/** @type {(text: string) => void} */ fn) { fromHost = fn; },
  sendMessage(/** @type {string} */ text) { sent.push(JSON.parse(text)); },
} });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { asksOf, goalAsk, planAsk, teamAction, isAnswered, isAccepting } = await import('../../src/Termilly.Desktop/wwwroot/js/teamstate.js');

const item = (id, kind, over = {}) => ({ id, kind, forYou: true, answer: null, text: '', from: 'orchestrator', task: null, at: '', choices: [], ...over });
const run = inbox => /** @type {any} */ ({ inbox });

test('a goal that looks done isn\'t one of the asks; what blocks the run is', () => {
  const r = run([item('q1', 'question'), item('g1', 'goal'), item('l1', 'land')]);
  assert.deepEqual(asksOf(r).map(i => i.id), ['q1', 'l1']);
  assert.equal(goalAsk(r)?.id, 'g1');
});

test('an ask answered with no words (Remind it) waits on you no more', () => {
  assert.deepEqual(asksOf(run([item('n1', 'no-report', { answer: '' }), item('q1', 'question')])).map(i => i.id), ['q1']);
  assert.equal(isAnswered(item('n1', 'no-report', { answer: '' })), true);
  assert.equal(isAnswered(item('n1', 'no-report')), false);
  assert.equal(isAnswered(item('n1', 'no-report', { answer: undefined })), false);
});

test('a goal answered (the run finished) or not for you is no goal waiting', () => {
  assert.equal(goalAsk(run([item('g1', 'goal', { answer: 'Finished' })])), null);
  assert.equal(goalAsk(run([item('g1', 'goal', { forYou: false })])), null);
});

/** The host's answer to the last thing the page asked of it. @param {string | null} error */
const hostAnswers = error => fromHost(JSON.stringify({ type: 'team:done', requestId: sent.at(-1).requestId, error }));

test('a plan approved waits on you no more while the host starts the run', async () => {
  const r = run([item('p1', 'plan'), item('q1', 'question')]);
  const approved = teamAction('r1', 'approve', { item: 'p1' });
  assert.equal(planAsk(r), null);
  assert.deepEqual(asksOf(r).map(i => i.id), ['q1']);
  hostAnswers(null);
  await approved;
});

test('a plan the host didn\'t approve waits on you again', async () => {
  const r = run([item('p1', 'plan')]);
  const approved = teamAction('r1', 'approve', { item: 'p1' });
  assert.equal(planAsk(r), null);
  hostAnswers('The Orchestrator changed the plan meanwhile: read the new one.');
  await assert.rejects(approved);
  assert.equal(planAsk(r)?.id, 'p1');
});

test('other answers leave their ask as it is until the host says', async () => {
  const r = run([item('q1', 'question')]);
  const answered = teamAction('r1', 'answer', { item: 'q1', text: 'Yes' });
  assert.deepEqual(asksOf(r).map(i => i.id), ['q1']);
  hostAnswers(null);
  await answered;
});

test('a task being accepted says so until the host answers, and is asked for once', async () => {
  const before = sent.length;
  const first = teamAction('r1', 'land', { item: 'l1', task: 1 });
  assert.equal(isAccepting('l1'), true);
  assert.equal(isAccepting('l2'), false);
  const second = teamAction('r1', 'land', { item: 'l1', task: 1 });
  assert.equal(sent.length, before + 1);
  assert.deepEqual(asksOf(run([item('l1', 'land')])).map(i => i.id), ['l1']);
  hostAnswers(null);
  await Promise.all([first, second]);
  assert.equal(isAccepting('l1'), false);
});

test('a task the host didn\'t accept can be accepted again', async () => {
  const refused = teamAction('r1', 'land', { item: 'l1', task: 1 });
  hostAnswers('The team branch needs fixing first.');
  await assert.rejects(refused);
  assert.equal(isAccepting('l1'), false);
});
