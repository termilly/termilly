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
  const offered = LAYOUT.html().split('data-setting="interface.sidebarMark"')[1].split('</button></span>')[0];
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
  const offered = LAYOUT.html().split('data-setting="interface.workspaceMark"')[1].split('</button></span>')[0];
  assert.deepEqual([...offered.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...SETTING_VALUES.workspaceMark.all]);
  assert.ok(offered.includes('Normal'));
  for (const mark of SETTING_VALUES.workspaceMark.all) assert.equal(css.includes(`[data-workspace-mark="${mark}"]`), mark !== 'normal', mark);
});

test('Colour names is a switch, with a look that gives way to the accent colour on the open workspace', () => {
  assert.ok(LAYOUT.html().includes('data-setting="interface.workspaceNameColors"'));
  const names = css.lastIndexOf(':root.ws-name-colors');
  assert.ok(names > 0 && names < css.indexOf(':root[data-workspace-mark="name"]'), 'the accent colour’s rule comes after');
});

test('Colour names has each workspace’s own colour to use, here and on other computers', async () => {
  for (const [file, row] of [['sidebar.js', 'data-ws='], ['remotepc.js', 'data-pc-workspace=']]) {
    const source = await readFile(new URL(`${root}js/${file}`, import.meta.url), 'utf8');
    const rows = source.split('\n').filter(line => line.includes('class="ws-row') && line.includes(row));
    assert.equal(rows.length, 1, file);
    assert.match(rows[0], /style="--ws-color:\$\{cssColor\(\w+\.color\)\}"/, file);
  }
});

test('the selected workspace’s name has the selected terminal’s size, colour and weight', async () => {
  const sidebar = await readFile(new URL(`${root}css/sidebar.css`, import.meta.url), 'utf8');
  const size = (/** @type {string} */ selector) => sidebar.split(`${selector} {`)[1].split('}')[0].match(/font-size: ([^;]+);/)?.[1];
  assert.equal(size('.ws-row'), size('.tab-row'));
  // Each rule on the selected terminal's letters is the selected workspace's too.
  const letters = css.split('}').filter(rule => rule.includes('.tab-row.focused') && /[{;] *(color|font-[a-z]+):/.test(rule));
  assert.equal(letters.length, 2, 'its colour and its weight');
  for (const rule of letters) assert.ok(rule.includes('.ws-row.active'), rule);
  assert.ok(css.includes(':is(.ws-row.active :is(.ws-name, .mc-name), .tab-row.focused .name) { font-weight: 400; }'));
});

test('a workspace’s name is grey, bright while it’s open or has news, and bolder with news', async () => {
  const sidebar = await readFile(new URL(`${root}css/sidebar.css`, import.meta.url), 'utf8');
  assert.match(sidebar.split('.ws-row {')[1].split('}')[0], /[^-]color: var\(--text-name\);/);
  assert.ok(sidebar.includes('.ws-row.unread:not(.active) .ws-name { color: var(--text-strong); font-weight: 600; }'));
  assert.ok(css.includes(':is(.ws-row.active, .tab-row.focused) { color: var(--text-strong); }'));
});

test('the first row meets the Workspaces heading: no room between them for its highlight to leave', async () => {
  const sidebar = await readFile(new URL(`${root}css/sidebar.css`, import.meta.url), 'utf8');
  const head = /\n\.side-head \{([^}]*)\}/.exec(sidebar)?.[1] ?? '';
  assert.ok(head.includes('height: 30px;'), 'the heading rule');
  assert.doesNotMatch(head, /margin/);
  assert.match(sidebar, /\n\.side-list \{ [^}]*padding: 0 0 6px 6px;/);
});
