// @ts-check
// Tests for Agentic's rules (js/agenticrules.js).
// Run with: node --test tests/js/agenticrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEWS, MOST_NEWS, STANDS, newsBetween, beganBetween, withNews, isListed, standsIn, isGit, newsByAgent, repeats, lanesOf } from '../../src/Termilly.Desktop/wwwroot/js/agenticrules.js';

const MINUTE = 60_000;
/** @param {string} tab @param {string} kind @param {number} minute */
const news = (tab, kind, minute) => ({ tab, chat: 'chat', kind, at: minute * MINUTE, profile: 'claude' });
const stood = (/** @type {string | null} */ state, /** @type {string | null} */ merged = null) => ({ state, merged });

test('what becomes of an agent is news once', () => {
  assert.equal(newsBetween(stood('working'), stood('needs-input')), NEWS.ask);
  assert.equal(newsBetween(stood('needs-input'), stood('needs-input')), null);
  assert.equal(newsBetween(stood('needs-input'), stood('working')), NEWS.answer);
  assert.equal(newsBetween(stood('idle'), stood('working')), null);
  assert.equal(newsBetween(stood('working'), stood('done')), NEWS.done);
  assert.equal(newsBetween(stood('working'), stood('error')), NEWS.error);
  assert.equal(newsBetween(stood('done'), stood('done', 'abc')), NEWS.merged);
  assert.equal(newsBetween(stood('done', 'abc'), stood('done', 'abc')), null);
  assert.equal(newsBetween(stood('done', 'abc'), stood('done')), null, 'a merge undone');
});

test('a workspace keeps the newest', () => {
  /** @type {any[]} */ let list = [];
  for (let i = 0; i < MOST_NEWS + 5; i++) list = withNews(list, news('a', NEWS.done, i));
  assert.equal(list.length, MOST_NEWS);
  assert.equal(list[0].at, 5 * MINUTE);
});

test('a round of work begins once, and goes on with the user’s answer', () => {
  assert.deepEqual([null, 'idle', 'done', 'error', 'needs-input', 'working'].map(state => beganBetween(stood(state), stood('working'))), [true, true, true, true, false, false]);
  assert.equal(beganBetween(stood('working'), stood('done')), false);
});

test('rounds take no place of what Agentic lists, and don’t pile up by themselves', () => {
  /** @type {any[]} */ let list = [];
  for (let i = 0; i < MOST_NEWS + 5; i++) for (const kind of [NEWS.again, NEWS.done]) list = withNews(list, news('a', kind, i));
  assert.equal(list.filter(isListed).length, MOST_NEWS);
  assert.equal(list.find(isListed).at, 5 * MINUTE);
  for (let i = 0; i < 5 * MOST_NEWS; i++) list = withNews(list, news('a', NEWS.again, i));
  assert.deepEqual([list.length, list.filter(isListed).length, list.at(-1).at], [2 * MOST_NEWS, MOST_NEWS, (5 * MOST_NEWS - 1) * MINUTE]);
});

test('what needs the user comes before what works, and a finished one is done', () => {
  const t = { needs: false, failed: false, busy: false, finished: false };
  assert.equal(standsIn(t), STANDS.idle);
  assert.equal(standsIn({ ...t, finished: true }), STANDS.done);
  assert.equal(standsIn({ ...t, finished: true, busy: true }), STANDS.working);
  assert.equal(standsIn({ ...t, busy: true, failed: true }), STANDS.needs);
  assert.equal(standsIn({ ...t, busy: true, needs: true }), STANDS.needs);
});

test('git’s news are the commits and merges', () => {
  assert.deepEqual(Object.values(NEWS).filter(isGit).toSorted(), [NEWS.commit, NEWS.merged]);
});

test('an agent’s news are one group, where its newest is; the chat’s stand alone', () => {
  const rows = newsByAgent([news('a', NEWS.start, 1), news('chat', NEWS.prompt, 2), news('b', NEWS.start, 3), news('a', NEWS.done, 4), news('chat', NEWS.done, 5)], 'chat');
  assert.deepEqual(rows.map(row => row.map(n => `${n.tab} ${n.kind}`)), [['chat done'], ['a done', 'a start'], ['b start'], ['chat prompt']]);
});

test('the same several times in a row is one, unless each says something else', () => {
  const list = [news('a', NEWS.done, 5), news('a', NEWS.done, 4), news('a', NEWS.ask, 3), news('a', NEWS.done, 2), { ...news('a', NEWS.commit, 1), text: 'one' }, { ...news('a', NEWS.commit, 0), text: 'two' }];
  assert.deepEqual(repeats(list).map(row => row.length), [2, 1, 1, 1, 1]);
});

test('agents at the same time have a line each, and a line is used again', () => {
  const rows = [news('c', NEWS.start, 9), news('b', NEWS.done, 8), news('a', NEWS.done, 7), news('chat', NEWS.prompt, 6), news('b', NEWS.start, 5), news('a', NEWS.start, 4), news('d', NEWS.done, 3)];
  const lanes = lanesOf(rows, 'chat', 5);
  assert.deepEqual([...lanes].map(([tab, l]) => [tab, l.lane, l.from, l.to]), [['c', 0, 0, 0], ['b', 0, 1, 4], ['a', 1, 2, 5], ['d', 0, 6, 6]]);
});

test('an agent more than there are lines for has none', () => {
  const rows = [news('a', NEWS.done, 9), news('b', NEWS.done, 8), news('b', NEWS.start, 1), news('a', NEWS.start, 0)];
  assert.deepEqual([...lanesOf(rows, 'chat', 1).values()].map(l => l.lane), [0, null]);
});
