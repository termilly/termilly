// Tests for the Done and Errors tabs' list (src/Termilly.Desktop/wwwroot/js/inboxgroups.js).
// Run with: node --test tests/js/inboxgroups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for inboxgroups.js and what it imports to load.
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
  getElementById: () => null, createElement: () => ({ style: {}, classList: { add() {} }, setAttribute() {}, append() {} }),
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
const { historyHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxgroups.js');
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
