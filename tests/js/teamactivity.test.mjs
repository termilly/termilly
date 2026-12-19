// Tests for a run's Activity under its Summary (src/Termilly.Desktop/wwwroot/js/teamactivity.js,
// research/mockups/team-finish 08A): folded to one line until opened, then the messages with filters.
// Run with: node --test tests/js/teamactivity.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { summaryActivityHtml, ACT_FILTER } = await import('../../src/Termilly.Desktop/wwwroot/js/teamactivity.js');

/** @param {string} from @param {string} to @param {string} kind @param {string} text @param {string} at */
const msg = (from, to, kind, text, at) => ({ from, to, kind, text, at: `2026-12-03T${at}:00Z` });

const run = {
  members: [{ id: 'b1', role: 'builder', name: 'Builder 1' }, { id: 'rev', role: 'reviewer', name: 'Reviewer' }],
  messages: [
    msg('b1', 'you', 'question', 'Where should it save?', '14:21'),
    msg('you', 'b1', 'answer', 'Ask every time', '14:23'),
    msg('b1', 'rev', 'report', '#1 is ready', '14:31'),
    msg('rev', 'b1', 'sendback', '#1 back: slashes break it', '14:36'),
    msg('termilly', 'you', 'landed', '#1 accepted', '14:50'),
  ],
};

test('folded, Activity is one line: how many messages and from when to when', () => {
  const html = summaryActivityHtml(/** @type {any} */ (run), { folded: true, filter: ACT_FILTER.all });
  assert.match(html, /Activity/);
  assert.match(html, /5 messages/);
  assert.doesNotMatch(html, /Ask every time/);
});

test('open, it lists the messages with the filters and how many each has', () => {
  const html = summaryActivityHtml(/** @type {any} */ (run), { folded: false, filter: ACT_FILTER.all });
  assert.match(html, /Ask every time/);
  for (const [word, n] of [['All', 5], ['You', 3], ['Reviews', 2], ['Termilly', 1]]) assert.match(html, new RegExp(`${word} <i>${n}</i>`));
});

test('a filter keeps only its messages: you, reviews (to or from the Reviewer), Termilly', () => {
  const shown = (/** @type {string} */ filter) => summaryActivityHtml(/** @type {any} */ (run), { folded: false, filter });
  assert.doesNotMatch(shown(ACT_FILTER.you), /#1 is ready/);
  assert.match(shown(ACT_FILTER.reviews), /slashes break it/);
  assert.doesNotMatch(shown(ACT_FILTER.reviews), /Ask every time/);
  assert.match(shown(ACT_FILTER.termilly), /#1 accepted/);
  assert.doesNotMatch(shown(ACT_FILTER.termilly), /Where should it save/);
});
