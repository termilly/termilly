// Tests for the notification center's history (src/Termilly.Desktop/wwwroot/js/inboxhistory.js): what an agent said
// becomes a row per event, sorted into Needs you, Errors and Done; Done and Errors are kept until cleared, read or
// not, and shown by day. Run with: node --test tests/js/inboxhistory.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { STATUS, statusOf, inViewSkipped, addRow, seenWhere, openedWhere, isDimmed, dayLabel, byDay, keepCleared, savedRows, HISTORY_MAX } =
  await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');
const { AGENT_STATE } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

const HOUR_MS = 3600 * 1000;
/** Noon on a day, local time, so "today" and "yesterday" don't depend on where the test runs. */
const NOON = new Date(2026, 11, 4, 12, 0, 0).getTime();

/** A row as js/inbox.js keeps one. */
const row = (key, status, at, seen = false) => ({ key, tabId: 't1', status, at, seen, detail: key });

test('waiting for the user, its bell, an error and a finished turn each have their group', () => {
  assert.equal(statusOf(AGENT_STATE.needsInput, false), STATUS.needs);
  assert.equal(statusOf(AGENT_STATE.attention, false), STATUS.needs);
  assert.equal(statusOf(AGENT_STATE.error, false), STATUS.error);
  assert.equal(statusOf(AGENT_STATE.done, false), STATUS.done);
});

test('working, idle and exited are no news', () => {
  for (const s of [AGENT_STATE.working, AGENT_STATE.idle, AGENT_STATE.exited]) assert.equal(statusOf(s, false), null);
});

test('a team member\'s finished turn is its team\'s business, but its asks, alerts and errors are yours', () => {
  assert.equal(statusOf(AGENT_STATE.done, true), null);
  assert.equal(statusOf(AGENT_STATE.attention, true), STATUS.needs);
  assert.equal(statusOf(AGENT_STATE.needsInput, true), STATUS.needs);
  assert.equal(statusOf(AGENT_STATE.error, true), STATUS.error);
});

test('a finish is kept beside the terminal\'s newer events, newest first', () => {
  const first = addRow([], row('t1:done:1', STATUS.done, 1));
  const both = addRow(first, row('t1:done:2', STATUS.done, 2));
  assert.deepEqual(both.map(r => r.key), ['t1:done:2', 't1:done:1']);
});

test('the same event taken twice is one row', () => {
  const once = addRow([], row('t1:done:1', STATUS.done, 1));
  assert.equal(addRow(once, row('t1:done:1', STATUS.done, 1)).length, 1);
});

test('the history keeps the newest few hundred', () => {
  let rows = [];
  for (let i = 0; i < HISTORY_MAX + 5; i++) rows = addRow(rows, row(`t1:done:${i}`, STATUS.done, i));
  assert.equal(rows.length, HISTORY_MAX);
  assert.equal(rows[0].key, `t1:done:${HISTORY_MAX + 4}`);
});

test('focusing a terminal marks its rows seen, and says so', () => {
  const rows = [row('a', STATUS.done, 1), { ...row('b', STATUS.error, 2), tabId: 't2' }];
  const { rows: after, changed } = seenWhere(rows, r => r.tabId === 't1');
  assert.equal(changed, true);
  assert.deepEqual(after.map(r => r.seen), [true, false]);
  assert.equal(seenWhere(after, r => r.tabId === 't1').changed, false);
});

test('focusing a terminal leaves its rows unopened, so they are not dimmed', () => {
  const { rows } = seenWhere([row('a', STATUS.done, 1)], r => r.tabId === 't1');
  assert.equal(rows[0].opened, undefined);
});

test('clicking a row opens it, once', () => {
  const rows = [row('a', STATUS.done, 1), row('b', STATUS.error, 2)];
  const { rows: after, changed } = openedWhere(rows, r => r.key === 'a');
  assert.equal(changed, true);
  assert.deepEqual(after.map(r => r.opened === true), [true, false]);
  assert.equal(openedWhere(after, r => r.key === 'a').changed, false);
});

test('a Done or Errors row dims only once both opened and seen', () => {
  const seenOnly = row('a', STATUS.done, 1, true);
  assert.equal(isDimmed(seenOnly), false, 'watched or its terminal focused: bright');
  assert.equal(isDimmed({ ...row('g', STATUS.done, 1), opened: true }), false, 'a goal clicked while it waits: bright');
  assert.equal(isDimmed({ ...seenOnly, opened: true }), true);
  assert.equal(isDimmed({ ...row('e', STATUS.error, 1, true), opened: true }), true);
  assert.equal(isDimmed({ ...row('n', STATUS.needs, 1, true), opened: true }), false, 'Needs you never dims');
});

test('saved rows keep whether they were opened', () => {
  const saved = [{ ...row('a', STATUS.done, 1, true), opened: true }, row('b', STATUS.done, 2, true), { ...row('c', STATUS.done, 3), opened: 'yes' }];
  assert.deepEqual(savedRows(saved).map(r => r.opened), [true, false, false]);
});

test('days read Today and Yesterday, then the date', () => {
  assert.equal(dayLabel(NOON - HOUR_MS, NOON), 'Today');
  assert.equal(dayLabel(NOON - 20 * HOUR_MS, NOON), 'Yesterday');
  assert.notEqual(dayLabel(NOON - 60 * HOUR_MS, NOON), 'Yesterday');
});

test('rows by day, newest day first, each day\'s rows in the order given', () => {
  const rows = [row('a', STATUS.done, NOON - HOUR_MS), row('b', STATUS.done, NOON - 2 * HOUR_MS), row('c', STATUS.done, NOON - 24 * HOUR_MS)];
  assert.deepEqual(byDay(rows, NOON).map(d => [d.label, d.rows.map(r => r.key)]), [['Today', ['a', 'b']], ['Yesterday', ['c']]]);
});

test('cleared keys are remembered, the newest few hundred', () => {
  const kept = keepCleared(['a', 'b'], ['b', 'c'], 3);
  assert.deepEqual(kept, ['a', 'b', 'c']);
  assert.deepEqual(keepCleared(kept, ['d'], 3), ['b', 'c', 'd']);
});

test('saved rows come back only as Done or Errors rows with a key and a time', () => {
  const saved = [row('a', STATUS.done, 1), row('b', STATUS.needs, 2), { key: 'c' }, null, 'x', row('d', STATUS.error, 3, true)];
  assert.deepEqual(savedRows(saved).map(r => r.key), ['a', 'd']);
  assert.deepEqual(savedRows(undefined), []);
});

test('with Skip terminals in view on, what a terminal says in front of the user stays out of the center', () => {
  // What needs the user stays out while they look at it; it comes in if they look away without answering.
  assert.equal(inViewSkipped(STATUS.needs, { inView: true, unread: false }), true);
  assert.equal(inViewSkipped(STATUS.needs, { inView: false, unread: false }), false);
  // A finish or an error goes by where it happened: in view, it's never taken in, even after the user looks away.
  assert.equal(inViewSkipped(STATUS.done, { inView: false, unread: false }), true);
  assert.equal(inViewSkipped(STATUS.error, { inView: true, unread: false }), true);
  assert.equal(inViewSkipped(STATUS.done, { inView: false, unread: true }), false);
  assert.equal(inViewSkipped(STATUS.error, { inView: true, unread: true }), false);
});
