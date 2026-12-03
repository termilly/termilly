// Tests for which tabs the notification center shows (src/Termilly.Desktop/wwwroot/js/inboxtabs.js).
// Run with: node --test tests/js/inboxtabs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { INBOX_TAB, tabsShown, shownTab } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxtabs.js');

test('with no team run live there are no tabs, so no Teams tab', () => {
  assert.equal(tabsShown(0), false);
});

test('a live team run brings the tabs back', () => {
  assert.equal(tabsShown(1), true);
});

test('Teams picked while no run is live shows Terminals', () => {
  assert.equal(shownTab(INBOX_TAB.teams, 0), INBOX_TAB.terminals);
});

test('Teams picked while a run is live shows Teams', () => {
  assert.equal(shownTab(INBOX_TAB.teams, 2), INBOX_TAB.teams);
});

test('Terminals, or nothing picked yet, shows Terminals', () => {
  assert.equal(shownTab(INBOX_TAB.terminals, 1), INBOX_TAB.terminals);
  assert.equal(shownTab(undefined, 1), INBOX_TAB.terminals);
  assert.equal(shownTab(undefined, 0), INBOX_TAB.terminals);
});
