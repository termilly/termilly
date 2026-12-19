import test from 'node:test';
import assert from 'node:assert/strict';
import { runHolding, runHoldingTask, refuseLocked, holdsKey } from '../../src/Termilly.Desktop/wwwroot/js/todolock.js';

const run = (/** @type {Record<string, any>} */ over) => ({ id: 'r1', name: 'Fix login', state: 'running', todo: { task: 't1' }, alsoTodo: ['t2'], ...over });

test('a run that is not done holds its own task and the others it took', () => {
  const runs = [run({})];
  assert.equal(runHolding(runs, 't1')?.id, 'r1');
  assert.equal(runHolding(runs, 't2')?.id, 'r1');
  assert.equal(runHolding(runs, 't3'), null);
});

test('every state before done locks; done unlocks', () => {
  for (const state of ['planning', 'plan-ready', 'running', 'paused', 'closed', 'finished']) {
    assert.ok(runHolding([run({ state })], 't1'), state);
  }
  assert.equal(runHolding([run({ state: 'done' })], 't1'), null);
});

test('a run with no To do task holds none', () => {
  assert.equal(runHolding([run({ todo: null, alsoTodo: [] })], 't1'), null);
  assert.equal(runHolding([run({ todo: null, alsoTodo: undefined })], 't1'), null);
});

test('a locked task is refused with the run named; an unlocked one passes', () => {
  assert.throws(() => refuseLocked([run({})], { id: 't1', text: 'Fix login' }), /locked: the team run "Fix login"/);
  assert.doesNotThrow(() => refuseLocked([run({ state: 'done' })], { id: 't1', text: 'Fix login' }));
});

test('a done task is no longer held: the run closed it, so it can be reopened or deleted', () => {
  assert.equal(runHoldingTask([run({ state: 'closed' })], { id: 't1', done: true }), null);
  assert.equal(runHoldingTask([run({ state: 'closed' })], { id: 't1' })?.id, 'r1');
  assert.doesNotThrow(() => refuseLocked([run({ state: 'finished' })], { id: 't1', text: 'Fix login', done: true }));
});

test('the holds stay the same while a run only works on; they change when it takes, frees or ends', () => {
  const now = holdsKey([run({})]);
  assert.equal(holdsKey([run({ cost: 4, members: [{ state: 'working' }] })]), now);
  assert.notEqual(holdsKey([run({ alsoTodo: [] })]), now);
  assert.notEqual(holdsKey([run({ state: 'done' })]), now);
  assert.notEqual(holdsKey([run({ name: 'Fix logout' })]), now);
});
