// Tests for the Done and Errors tabs' list (src/Termilly.Desktop/wwwroot/js/inboxgroups.js).
// Run with: node --test tests/js/inboxgroups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// A page for inboxgroups.js, inboxrows.js and what they import, so it's loaded before them.
import './domstub.mjs';

const { noteEntry } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxrows.js');
const { scheduleEntry: runEntry } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxschedule.js');
const { historyHtml, groupHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxgroups.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');

const NOW = Date.UTC(2026, 11, 5, 12);
const row = { at: NOW, html: '<div class="row">Claude Code</div>', key: 'k', status: STATUS.done, tabId: null, dot: 'done', unread: false, waiting: false };

test('Done and Errors keep their Clear but don\'t count their rows again: the tab says how many', () => {
  for (const status of [STATUS.done, STATUS.error]) {
    const html = historyHtml(status, [{ ...row, status }], NOW);
    assert.match(html, /data-clear-group=/);
    assert.doesNotMatch(html, /\b1 (finished|error)\b/);
  }
});

const DAY = 24 * 60 * 60 * 1000;
const ctx = { draft: () => '', failure: () => undefined, busy: () => false, teamExtra: () => '' };
const note = (detail, status = STATUS.done) => noteEntry({ key: 'n', tabId: null, status, detail, at: NOW, seen: false, watched: false, name: 'ends' }, ctx).html;
const wordsOf = html => html.match(/<span class="inbox-detail">([^]*?)<\/span>/)?.[1];

test('Clear sits on the first day\'s line, once', () => {
  const html = historyHtml(STATUS.done, [row, { ...row, key: 'old', at: NOW - DAY }], NOW);
  assert.equal(html.match(/data-clear-group=/g)?.length, 1);
  assert.match(html, /<div class="inbox-day"><span>Today<\/span><button class="inbox-group-clear"/);
  assert.match(html, /<div class="inbox-day"><span>Yesterday<\/span><\/div>/);
});

test('Done and Errors show more of what was said than All', () => {
  assert.match(historyHtml(STATUS.done, [row], NOW), /^<div class="inbox-history">/);
  assert.doesNotMatch(groupHtml({ status: STATUS.done, lead: '', name: 'Done', cls: 'done', rows: [row] }, false), /inbox-history/);
});

test('a row has no dot, its tab or its group says what it is; a failed schedule keeps its red one', () => {
  for (const status of [STATUS.done, STATUS.error, STATUS.needs]) assert.doesNotMatch(note('Finished', status), /inbox-dot/);
  const ran = { id: 's', title: 'Nightly: done', detail: 'ok', failed: false, at: NOW };
  const scheduleEntry = n => runEntry(n, { style: '', open: false, output: undefined });
  assert.doesNotMatch(scheduleEntry(ran).html, /inbox-dot/);
  assert.match(scheduleEntry({ ...ran, failed: true }).html, /inbox-dot err/);
});

test('a row says its words without Markdown marks, and still escaped', () => {
  assert.equal(wordsOf(note('## Done\nthe **Done** group in `a.js`, see [the page](https://x.test/a)')), 'Done\nthe Done group in a.js, see the page');
  assert.equal(wordsOf(note('`<b>` & 2 * 3 * 4, snake_case_name')), '&lt;b&gt; &amp; 2 * 3 * 4, snake_case_name');
});

test('a team row names who in it said it, and nothing after the run when nobody did', () => {
  const row = (/** @type {string} */ who) => noteEntry({ key: 'n', tabId: null, status: STATUS.done, detail: 'Accepted: #2 Export', at: NOW, seen: false, watched: false, team: { run: 'r1', runName: 'Notepad', who } }, ctx).html;
  assert.match(row('Orchestrator'), /inbox-where-name">Orchestrator</);
  assert.doesNotMatch(row(''), /inbox-where/);
  assert.match(row(''), /inbox-detail">Accepted: #2 Export</);
});
