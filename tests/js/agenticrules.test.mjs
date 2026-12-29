// @ts-check
// Tests for Agentic's rules (js/agenticrules.js).
// Run with: node --test tests/js/agenticrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEWS, MOST_NEWS, STANDS, newsBetween, withNews, standsIn, newsRows, rowKey, howMany } from '../../src/Termilly.Desktop/wwwroot/js/agenticrules.js';

const MINUTE = 60_000;
/** @param {string} tab @param {string} kind @param {number} minute */
const news = (tab, kind, minute) => ({ tab, chat: 'chat', kind, at: minute * MINUTE, name: tab, profile: 'claude' });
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

test('what needs the user comes before what works, and a finished one is done', () => {
  const t = { needs: false, failed: false, busy: false, finished: false };
  assert.equal(standsIn(t), STANDS.idle);
  assert.equal(standsIn({ ...t, finished: true }), STANDS.done);
  assert.equal(standsIn({ ...t, finished: true, busy: true }), STANDS.working);
  assert.equal(standsIn({ ...t, busy: true, failed: true }), STANDS.needs);
  assert.equal(standsIn({ ...t, busy: true, needs: true }), STANDS.needs);
});

test('the same news from several agents close together is one row, newest first', () => {
  const rows = newsRows([news('chat', NEWS.prompt, 0), news('a', NEWS.start, 1), news('b', NEWS.start, 2), news('chat', NEWS.done, 2), news('c', NEWS.start, 3), news('a', NEWS.done, 20)], 'chat');
  assert.deepEqual(rows.map(row => row.map(n => `${n.tab} ${n.kind}`)), [['a done'], ['c start', 'b start', 'a start'], ['chat done'], ['chat prompt']]);
  assert.equal(howMany(rows[1]), 3);
});

test('far apart, or of the chat itself, they stand alone', () => {
  assert.equal(newsRows([news('a', NEWS.done, 0), news('b', NEWS.done, 9)], 'chat').length, 2);
  assert.equal(newsRows([news('chat', NEWS.commit, 0), news('chat', NEWS.commit, 1), news('a', NEWS.commit, 1)], 'chat').length, 3);
});

test('a row that grows keeps its key', () => {
  const two = [news('a', NEWS.start, 1), news('b', NEWS.start, 2)];
  assert.equal(rowKey(newsRows(two, 'chat')[0]), rowKey(newsRows([...two, news('c', NEWS.start, 3)], 'chat')[0]));
});
