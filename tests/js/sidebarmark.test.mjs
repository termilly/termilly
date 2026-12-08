// Tests for how the sidebar marks where you are (Settings › Appearance › Layout, Highlight): the choice reaches the page,
// and every choice has a look (js/workspacelook.js, js/settings/appearancelayout.js, css/sidebarmark.css).
// Run with: node --test tests/js/sidebarmark.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const { state, emit, EVENTS } = await import(`${root}js/store.js`);
const { SETTING_VALUES } = await import(`${root}js/constants.js`);
await import(`${root}js/workspacelook.js`);
const { default: LAYOUT } = await import(`${root}js/settings/appearancelayout.js`);
const css = await readFile(new URL(`${root}css/sidebarmark.css`, import.meta.url), 'utf8');
const shown = () => globalThis.document.documentElement.dataset.sidebarMark;

test('the terminal is marked until another highlight is picked, which shows at once', () => {
  assert.equal(shown(), 'terminal');
  for (const mark of SETTING_VALUES.sidebarMark.all) {
    state.settings.interface = { ...state.settings.interface, sidebarMark: mark };
    emit(EVENTS.settings);
    assert.equal(shown(), mark);
  }
});

test('Settings offers every highlight, and each has its look', () => {
  const offered = LAYOUT.html().split('data-setting="interface.sidebarMark"')[1].split('</span>')[0];
  assert.deepEqual([...offered.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...SETTING_VALUES.sidebarMark.all]);
  for (const mark of SETTING_VALUES.sidebarMark.all) assert.ok(css.includes(`[data-sidebar-mark="${mark}"]`), mark);
});

test('the open workspace has the softer mark until another is picked, which shows at once', () => {
  const { dataset } = globalThis.document.documentElement;
  assert.equal(dataset.workspaceMark, 'soft');
  for (const mark of SETTING_VALUES.workspaceMark.all) {
    state.settings.interface = { ...state.settings.interface, workspaceMark: mark };
    emit(EVENTS.settings);
    assert.equal(dataset.workspaceMark, mark);
  }
});

test('Settings offers every workspace highlight, and each has its look, Normal none of its own', () => {
  const offered = LAYOUT.html().split('data-setting="interface.workspaceMark"')[1].split('</span>')[0];
  assert.deepEqual([...offered.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...SETTING_VALUES.workspaceMark.all]);
  assert.ok(offered.includes('Normal'));
  for (const mark of SETTING_VALUES.workspaceMark.all) assert.equal(css.includes(`[data-workspace-mark="${mark}"]`), mark !== 'normal', mark);
});

test('a workspace’s name is never brighter than its computer’s, and bolder only with news', async () => {
  const sidebar = await readFile(new URL(`${root}css/sidebar.css`, import.meta.url), 'utf8');
  const rule = (/** @type {string} */ selector) => sidebar.split(`\n${selector} {`)[1].split('}')[0];
  for (const selector of ['.ws-row', '.mc-row']) assert.match(rule(selector), /[^-]color: var\(--text\);/, selector);
  assert.equal(rule('.ws-row.unread .ws-name').trim(), 'font-weight: 500;');
  assert.ok(!css.includes('.ws-row.active { color'));
});
