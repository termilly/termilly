// Tests for the notification center's tabs (src/Termilly.Desktop/wwwroot/js/inboxtabs.js): All, Needs you, Done and
// Errors, and what each counts. Run with: node --test tests/js/inboxtabs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { INBOX_TAB, shownTab, tabsHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxtabs.js');

test('the tab picked is shown', () => {
  for (const tab of Object.values(INBOX_TAB)) assert.equal(shownTab(tab), tab);
});

test('nothing picked yet, or the old Terminals and Teams tabs, show All', () => {
  assert.equal(shownTab(undefined), INBOX_TAB.all);
  assert.equal(shownTab('terminals'), INBOX_TAB.all);
  assert.equal(shownTab('teams'), INBOX_TAB.all);
});

test('the tabs in order, the one shown marked', () => {
  const html = tabsHtml(INBOX_TAB.done, { needs: 0, done: 0, errors: 0 });
  assert.deepEqual([...html.matchAll(/data-inbox-tab="([^"]+)"/g)].map(m => m[1]), [INBOX_TAB.all, INBOX_TAB.needs, INBOX_TAB.done, INBOX_TAB.errors]);
  assert.match(html, /class="on" data-inbox-tab="done"/);
  assert.doesNotMatch(html, /tm-need|tm-done|tm-error/);
});

test('Needs you shows its count in amber, Done in green, Errors in red', () => {
  const html = tabsHtml(INBOX_TAB.all, { needs: 4, done: 3, errors: 1 });
  assert.match(html, /Needs you <span class="tm-need" style="[^"]*">4<\/span>/);
  assert.match(html, /Done <span class="tm-done" style="[^"]*">3<\/span>/);
  assert.match(html, /Errors <span class="tm-error" style="[^"]*">1<\/span>/);
});

test('each tab counts every row it lists, read or not', async () => {
  const { tabCountsOf } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxtabs.js');
  const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');
  const rows = [STATUS.needs, STATUS.done, STATUS.done, STATUS.error, STATUS.schedule].map(status => ({ status, dot: 'sched' }));
  // A schedule run that worked is listed on Done too.
  assert.deepEqual(tabCountsOf(rows), { needs: 1, done: 3, errors: 1 });
  assert.deepEqual(tabCountsOf([]), { needs: 0, done: 0, errors: 0 });
});
