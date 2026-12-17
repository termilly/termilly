// Tests for compactissues.js (src/Termilly.Desktop/wwwroot/js): the gitissue: picker with many open issues. It shows the
// list kept from last time at once, loads the newest behind it, and asks GitHub for what's typed.
// Run with: node --test tests/js/compactissues.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

await import('./domstub.mjs');
const { IssueMentions, SEARCH_WAIT_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/compactissues.js');

const choice = (n, title) => ({ text: `#${n} ${title}`, detail: 'ana', value: `GitHub issue #${n} (u/${n})`, tags: [] });
const FOLDER = 'C:/repo';
const settle = () => new Promise(resolve => setImmediate(resolve));

/** A picker that records what it was shown; a store, a clock and a GitHub that answer when the test says. */
function setup({ kept = null, newest = [], found = [] } = {}) {
  const shown = [];
  const picker = {
    show: (title, rows, start, typed, empty, loading, note) => shown.push({ rows, typed, empty, loading, note }),
    fill: (rows, empty, note) => shown.push({ rows, empty, note, filled: true }),
  };
  const saved = new Map(kept ? [[FOLDER, kept]] : []);
  const store = { read: f => saved.get(f) ?? null, write: (f, rows) => saved.set(f, rows) };
  const asks = [];
  const waiting = { list: null, find: null };
  const backend = { open: () => ({
    list: () => { asks.push('list'); return new Promise((ok, no) => { waiting.list = { ok: () => ok(newest), no }; }); },
    find: typed => { asks.push(`find ${typed}`); return new Promise((ok, no) => { waiting.find = { ok: () => ok(found), no }; }); },
  }) };
  const timers = [];
  const later = (run, ms) => timers.push({ run, ms }) && timers.length;
  const cancel = id => { if (id) timers[id - 1].run = () => {}; };
  const mentions = new IssueMentions(picker, backend, store, later, cancel);
  return { mentions, shown, saved, asks, waiting, timers };
}
const last = shown => shown[shown.length - 1];

test('the list kept from last time shows at once, saying it is updating', () => {
  const t = setup({ kept: [choice(5, 'Old one')] });
  t.mentions.offer(FOLDER, 0, '');
  assert.deepEqual(last(t.shown).rows.map(r => r.text), ['#5 Old one']);
  assert.equal(last(t.shown).loading, false, 'Enter does not wait');
  assert.equal(last(t.shown).note, 'Updating…');
});

test('with nothing kept the picker waits for the newest, then keeps them', async () => {
  const t = setup({ newest: [choice(9, 'New one')] });
  t.mentions.offer(FOLDER, 0, '');
  assert.equal(last(t.shown).loading, true);
  assert.equal(last(t.shown).empty, 'Loading issues…');
  t.waiting.list.ok();
  await settle();
  assert.deepEqual(last(t.shown).rows.map(r => r.text), ['#9 New one']);
  assert.equal(last(t.shown).note, '');
  assert.deepEqual(t.saved.get(FOLDER).map(r => r.text), ['#9 New one']);
});

test('the newest replace the kept list once they arrive', async () => {
  const t = setup({ kept: [choice(5, 'Old one')], newest: [choice(9, 'New one')] });
  t.mentions.offer(FOLDER, 0, '');
  t.waiting.list.ok();
  await settle();
  assert.deepEqual(last(t.shown).rows.map(r => r.text), ['#9 New one']);
  assert.equal(last(t.shown).note, '');
});

test('what is typed is asked of GitHub only once typing pauses, and its finds join the list', async () => {
  const t = setup({ kept: [choice(5, 'Flicker on resize')], found: [choice(5, 'Flicker on resize'), choice(387, 'Flicker in sidebar')] });
  t.mentions.offer(FOLDER, 0, 'fli');
  t.mentions.offer(FOLDER, 0, 'flic');
  assert.deepEqual(t.asks, ['list'], 'nothing asked while typing');
  assert.equal(t.timers.at(-1).ms, SEARCH_WAIT_MS);
  assert.equal(last(t.shown).note, 'Searching GitHub…');
  t.timers.at(-1).run();
  assert.deepEqual(t.asks, ['list', 'find flic'], 'the earlier key was cancelled');
  t.waiting.find.ok();
  await settle();
  assert.deepEqual(last(t.shown).rows.map(r => r.text), ['#5 Flicker on resize', '#387 Flicker in sidebar']);
  assert.equal(last(t.shown).note, 'Updating…');
});

test('an answer for words no longer typed is dropped', async () => {
  const t = setup({ kept: [], found: [choice(387, 'Flicker')] });
  t.mentions.offer(FOLDER, 0, 'flic');
  t.timers.at(-1).run();
  t.mentions.offer(FOLDER, 0, 'fl');
  t.waiting.find.ok();
  await settle();
  assert.deepEqual(last(t.shown).rows, [], 'nothing from the old words');
});

test('nothing is asked for an empty word, and a closed word drops the answers', async () => {
  const t = setup({ kept: [choice(5, 'A')] });
  t.mentions.offer(FOLDER, 0, '');
  assert.equal(t.timers.length, 0);
  t.mentions.forget();
  t.waiting.list.ok();
  await settle();
  assert.equal(t.shown.filter(s => s.filled).length, 0, 'the picker is not touched after the word is gone');
});

test('a failed update keeps the list that was shown and says why', async () => {
  const t = setup({ kept: [choice(5, 'Old one')] });
  t.mentions.offer(FOLDER, 0, '');
  t.waiting.list.no(new Error('GitHub didn\'t answer.'));
  await settle();
  assert.deepEqual(last(t.shown).rows.map(r => r.text), ['#5 Old one']);
  assert.equal(last(t.shown).note, 'GitHub didn\'t answer.');
});

test('a failed first load says why in the empty list', async () => {
  const t = setup();
  t.mentions.offer(FOLDER, 0, '');
  t.waiting.list.no(new Error('Sign in to GitHub first.'));
  await settle();
  assert.equal(last(t.shown).empty, 'Sign in to GitHub first.');
});

test('a terminal without a folder here says so and asks nothing', () => {
  const t = setup();
  t.mentions.offer(null, 0, 'x');
  assert.deepEqual(t.asks, []);
  assert.equal(last(t.shown).empty, 'This terminal has no folder on this computer.');
});
