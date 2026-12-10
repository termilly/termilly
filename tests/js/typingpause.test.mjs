// Tests for typingpause.js (src/Termilly.Desktop/wwwroot/js/typingpause.js): a search that's slow waits for a pause in
// typing, with the searching line shown meanwhile; a fast one runs at every key, as it always did.
// Run with: node --test tests/js/typingpause.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { typingPause } from '../../src/Termilly.Desktop/wwwroot/js/typingpause.js';

/** A clock and timers the test moves by hand; each search takes `cost` ms of it. */
function rig(cost) {
  const log = [];
  let clock = 0;
  /** @type {Map<number, { at: number, fn: () => void }>} */
  const due = new Map();
  let ids = 0;
  const timers = {
    set: (fn, ms) => { due.set(++ids, { at: clock + ms, fn }); return ids; },
    clear: id => due.delete(id),
  };
  const pause = typingPause({
    run: () => { clock += cost.value; log.push('run'); },
    show: on => log.push(on ? 'line on' : 'line off'),
    now: () => clock,
    timers,
  });
  const pass = ms => {
    clock += ms;
    for (const [id, t] of [...due]) if (t.at <= clock) { due.delete(id); t.fn(); }
  };
  return { pause, log, pass };
}

test('a fast search runs at every key, with no line, as before', () => {
  const { pause, log } = rig({ value: 5 });
  pause.runNow();
  pause.typed();
  pause.typed();
  assert.deepEqual(log.filter(l => l === 'run'), ['run', 'run', 'run']);
  assert.ok(!log.includes('line on'));
});

test('after a slow search, keys wait for a pause in typing, the line showing meanwhile', () => {
  const { pause, log, pass } = rig({ value: 400 });
  pause.runNow();
  log.length = 0;
  pause.typed();
  pass(50);
  pause.typed();
  pass(50);
  assert.deepEqual(log, ['line on', 'line on'], 'nothing searched while typing goes on');
  pass(200);
  assert.deepEqual(log.slice(-2), ['run', 'line off'], 'one search after the pause, then the line goes');
});

test('a key that acts on the results runs a waiting search first', () => {
  const { pause, log } = rig({ value: 400 });
  pause.runNow();
  log.length = 0;
  pause.typed();
  pause.flush();
  assert.deepEqual(log, ['line on', 'run', 'line off']);
  pause.flush();
  assert.equal(log.filter(l => l === 'run').length, 1, 'nothing waiting: nothing runs');
});

test('closing drops a waiting search and its line', () => {
  const { pause, log, pass } = rig({ value: 400 });
  pause.runNow();
  log.length = 0;
  pause.typed();
  pause.cancel();
  pass(1000);
  assert.deepEqual(log, ['line on', 'line off']);
});

test('once searching is fast again, keys run at once again', () => {
  const cost = { value: 400 };
  const { pause, log, pass } = rig(cost);
  pause.runNow();
  cost.value = 5;
  pause.typed();
  pass(200);
  log.length = 0;
  pause.typed();
  assert.deepEqual(log, ['run', 'line off']);
});

test('an answer from the host while a search waits runs nothing extra; with none waiting it searches again', () => {
  const { pause, log, pass } = rig({ value: 400 });
  pause.runNow();
  log.length = 0;
  pause.typed();
  pause.refresh();
  assert.deepEqual(log, ['line on'], 'the waiting search will have it');
  pass(200);
  pause.refresh();
  assert.deepEqual(log.filter(l => l === 'run').length, 2);
});
