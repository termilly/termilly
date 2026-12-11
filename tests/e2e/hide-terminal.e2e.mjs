// @ts-check
// Hide (was Set aside): the title bar's crossed eye hides a terminal; it stays in its workspace's list in its place,
// dimmed, with the eye, and a click on it there shows it again. No "Set aside" group, and no counts in the sidebar
// (research/mockups/hide-terminal A).
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/sidebar.js js/panes.js js/header.js js/minimal.js css/sidebar.css
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** The shown workspace's rows in the sidebar: each terminal's name, and "(hidden)" after a hidden one's. */
const rows = app => app.eval(() => [...globalThis.document.querySelectorAll('.ws-item .tab-tree .tab-row')]
  .filter(r => r.closest('.ws-item').querySelector('.ws-row.active'))
  .map(r => `${r.querySelector('.name').textContent}${r.classList.contains('hidden-tab') && r.querySelector('.tab-eye') ? ' (hidden)' : ''}`));

test('a hidden terminal stays in its place in the list, dimmed with an eye, and comes back from there', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'hide-terminal' });
    await app.waitFor('.pane .xterm');
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { newTab } = await t.import('panes.js');
      [...state.tabs.values()][0].name = 'one';
      await newTab({ name: 'two' });
      await newTab({ name: 'three' });
    });
    await until(async () => (await rows(app)).length === 3, 'three terminals listed');

    await app.eval(t => {
      const pane = t.$$('.pane').find(p => p.querySelector('.pane-name')?.textContent === 'two');
      pane.querySelector('.aside-btn').click();
    });
    await until(async () => (await rows(app)).join() === 'one,two (hidden),three', 'two hidden, in its place');
    assert.equal(await app.eval(t => t.$('.aside-btn').title), 'Hide');
    assert.equal(await app.eval(t => t.$('.aside-btn').nextElementSibling?.className), 'pane-btn close-btn', 'Hide sits just before Close');
    assert.equal(await app.eval(t => t.$$('.aside-head, .ws-count, .mc-count, .rail-count').length), 0, 'no Set aside group, no counts');

    await app.eval(t => t.$$('.tab-row.hidden-tab')[0].click());
    await until(async () => (await rows(app)).join() === 'one,two,three', 'two shown again');
    assert.ok(await app.eval(t => t.$$('.pane .pane-name').some(n => n.textContent === 'two')), 'back in the layout');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
