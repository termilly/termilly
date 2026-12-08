// Tests for other computers' terminals here that lost their connection (src/Termilly.Desktop/wwwroot/js/remotelost.js):
// each connects again once its computer is back and lists it, without trying over and over.
// Run with: node --test tests/js/remotelost.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { reconnects, REACH } = await import('../../src/Termilly.Desktop/wwwroot/js/remotelost.js');

/** The reconnects over a computer whose reach the test sets, and a clock the test moves on. */
function setup(reach = REACH.away) {
  const s = { reach, asked: /** @type {string[]} */ ([]), timers: /** @type {(() => void)[]} */ ([]) };
  const lost = reconnects({ reach: () => s.reach, again: id => s.asked.push(id), later: run => s.timers.push(run) });
  return { s, lost, pass: () => s.timers.splice(0).forEach(run => run()) };
}

test('a terminal connects again once its computer is back, and only once', () => {
  const { s, lost, pass } = setup();
  lost.add('t1');
  pass();
  lost.check();
  assert.deepEqual(s.asked, [], 'still away');
  s.reach = REACH.back;
  lost.check();
  lost.check(); // the computer's next state, while it connects
  assert.deepEqual(s.asked, ['t1']);
  assert.equal(lost.connected('t1'), true);
  assert.equal(lost.connected('t1'), false, 'later output is just output');
  lost.check();
  assert.deepEqual(s.asked, ['t1']);
});

test('a terminal lost while its computer stays online connects again by itself, after a moment', () => {
  const { s, lost, pass } = setup(REACH.back);
  lost.add('t1');
  lost.check();
  assert.deepEqual(s.asked, [], 'not at every state the computer sends');
  pass();
  assert.deepEqual(s.asked, ['t1']);
  lost.add('t1'); // that failed too
  lost.check();
  assert.deepEqual(s.asked, ['t1']);
  pass();
  assert.deepEqual(s.asked, ['t1', 't1']);
});

test('a terminal its computer does not list waits, and connects if it is listed later', () => {
  const { s, lost, pass } = setup(REACH.closed);
  lost.add('t1');
  pass();
  lost.check();
  assert.deepEqual(s.asked, []);
  s.reach = REACH.back; // Termilly there had only just started
  lost.check();
  assert.deepEqual(s.asked, ['t1']);
});

test('a terminal closed here is not connected again', () => {
  const { s, lost, pass } = setup(REACH.back);
  lost.add('t1');
  lost.delete('t1');
  pass();
  lost.check();
  assert.deepEqual(s.asked, []);
});
