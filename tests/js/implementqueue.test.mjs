// @ts-check
// Tests for Implement's queue (src/Termilly.Desktop/wwwroot/js/implementqueue.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ITEM, nextOf, ranOut, turnsLeft, waitWords, nightAt, isTonight, afterReset, isMissed, isOver, spentOf } = await import('../../src/Termilly.Desktop/wwwroot/js/implementqueue.js');
const { fitSetup } = await import('../../src/Termilly.Desktop/wwwroot/js/implementsetup.js');

const NOW = new Date(2026, 11, 22, 14, 0).getTime();
const MINUTE = 60_000;
/** @param {string[]} states @param {any} [setup] @param {any} [more] @returns {any} */
const job = (states, setup = {}, more = {}) => ({
  id: 'j', items: states.map((state, i) => ({ task: `t${i}`, branch: '', state })), together: false, startAt: null, startedAt: null, spent: { turns: 0, cost: 0 }, seen: {},
  setup: fitSetup(setup, { agents: ['claude'], reviewers: [], teams: [] }), ...more,
});
const names = (/** @type {any[]} */ items) => items.map(item => item.task);
const { waiting, going, over } = ITEM;

test('as many go at once as were asked for, in order', () => {
  assert.deepEqual(names(nextOf(job([waiting, waiting, waiting], { atOnce: 2 }), NOW)), ['t0', 't1']);
  assert.deepEqual(names(nextOf(job([over, going, waiting], { atOnce: 2 }), NOW)), ['t2']);
  assert.deepEqual(names(nextOf(job([going, waiting], { atOnce: 2, tree: false }), NOW)), [], 'one checkout: one after another');
  assert.deepEqual(names(nextOf(job([waiting, waiting, waiting], {}, { together: true }), NOW)), ['t0', 't1', 't2']);
});

test('nothing starts while it’s paused or early', () => {
  assert.deepEqual(nextOf(job([waiting], {}, { paused: 'x' }), NOW), []);
  assert.deepEqual(nextOf(job([waiting], {}, { startAt: NOW + MINUTE }), NOW), []);
  assert.equal(nextOf(job([waiting], {}, { startAt: NOW }), NOW).length, 1);
});

test('a start missed by long is missed; one just due, or already made, isn’t', () => {
  assert.equal(isMissed(job([waiting], {}, { startAt: NOW - 60 * MINUTE }), NOW), true);
  assert.equal(isMissed(job([waiting], {}, { startAt: NOW - MINUTE }), NOW), false);
  assert.equal(isMissed(job([waiting], {}, { startAt: NOW - 60 * MINUTE, startedAt: NOW }), NOW), false);
});

test('tonight is the next 23:00, tomorrow’s after it', () => {
  assert.equal(new Date(nightAt(NOW)).getHours(), 23);
  assert.equal(isTonight(NOW), true);
  assert.equal(isTonight(new Date(2026, 11, 22, 23, 30).getTime()), false);
});

test('a reset that’s over or not known starts nothing', () => {
  assert.equal(afterReset(null, NOW), null);
  assert.equal(afterReset(NOW / 1000 - 600, NOW), null);
  assert.equal(afterReset(NOW / 1000 + 600, NOW), NOW + 11 * MINUTE);
});

test('each limit runs out on its own, and none of them when there are none', () => {
  const spent = { seen: { a: { turns: 12, cost: 1 }, b: { turns: 8, cost: 4 } }, spent: { turns: 5, cost: 0 }, startedAt: NOW - 30 * MINUTE };
  assert.deepEqual(spentOf(job([going], {}, spent)), { turns: 25, cost: 5 });
  assert.equal(ranOut(job([going], {}, spent), NOW, 99), '');
  assert.match(ranOut(job([going], { limits: { turns: 25 } }, spent), NOW, null), /25 turns/);
  assert.equal(ranOut(job([going], { limits: { turns: 30 } }, spent), NOW, null), '');
  assert.match(ranOut(job([going], { limits: { minutes: 30 } }, spent), NOW, null), /30 minutes/);
  assert.match(ranOut(job([going], { limits: { cost: 5 } }, spent), NOW, null), /\$5/);
  assert.match(ranOut(job([going], { limits: { usage: 20 } }, spent), NOW, 80), /20%/);
  assert.equal(ranOut(job([going], { limits: { usage: 20 } }, spent), NOW, null), '');
  assert.equal(turnsLeft(job([going], { limits: { turns: 30 } }, spent)), 5);
  assert.equal(turnsLeft(job([going], {}, spent)), null);
});

test('a row says what its task waits for', () => {
  const time = () => '23:00';
  const three = job([going, waiting, waiting]);
  assert.equal(waitWords(three, three.items[1], NOW, time), 'Starts after one other');
  assert.equal(waitWords(three, three.items[2], NOW, time), 'Starts after 2 others');
  assert.equal(waitWords(three, three.items[0], NOW, time), '');
  const later = job([waiting], {}, { startAt: NOW + MINUTE });
  assert.equal(waitWords(later, later.items[0], NOW, time), 'Starts at 23:00');
  const paused = job([waiting], {}, { paused: 'its 30 turns are used up' });
  assert.equal(waitWords(paused, paused.items[0], NOW, time), 'Paused: its 30 turns are used up');
  assert.equal(isOver(job([over, over])), true);
});
