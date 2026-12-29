// Tests for the marks at a sidebar terminal row's end (css/sidebar.css, research/mockups/row-end-icons E): the pinned
// windows, the state and the arrow are one size with one space between them, set once for all.
// Run with: node --test tests/js/rowmarks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const css = file => readFileSync(new URL(`${root}css/${file}`, import.meta.url), 'utf8').replace(/\r/g, '');
const [sidebar, slider, agents, pulls] = ['sidebar.css', 'sidebarslider.css', 'agents.css', 'pullstatus.css'].map(css);
const { registerTool } = await import(`${root}js/workspacetools.js`);
const { state } = await import(`${root}js/store.js`);
const { ICONS } = await import(`${root}js/ui.js`);
for (const kind of ['git', 'todo', 'notepad']) registerTool(kind, { label: kind, icon: '<svg id="window"></svg>' });
const { rowPinsHtml } = await import(`${root}js/rowpins.js`);

test('one size and one space, 12px and 8px, are set in one place', () => {
  assert.match(sidebar, /:root \{[^}]*--mark: 12px; --mark-gap: 8px;/);
  assert.match(sidebar, /\.tab-row \.chips \{[^}]*gap: var\(--mark-gap\);/);
});

test('a pinned window is as large as the others, and is pressed up to halfway to the next', () => {
  assert.match(sidebar, /\n\.row-pin \{[^}]*width: calc\(var\(--mark\) \+ var\(--mark-gap\)\);/);
  assert.match(sidebar, /\n\.row-pin svg \{ width: var\(--mark\); height: var\(--mark\);/);
  assert.match(sidebar, /\n\.row-pins \{[^}]*margin: 0 calc\(var\(--mark-gap\) \/ -2\);/);
});

test('the state takes the same room, the pulsing dot with its ring too', () => {
  assert.match(sidebar, /\n\.tab-row \.activity\.mini \{ --size: var\(--mark\); margin: 0; \}/);
  assert.match(sidebar, /\n\.tab-row \.activity\.needs\.mini \{ --size: calc\(var\(--mark\) - 4px\); margin: 0 2px; \}/);
  assert.match(agents, /\.tab-row \.chips > \.agent-stop \{ margin: 0 calc\(\(var\(--mark\) - 16px\) \/ 2\); \}/);
});

test('a row with no state keeps its room, and the arrow stands one space after it', () => {
  assert.match(sidebar, /\.chips > \.tasks-mark:last-child \{ margin-right: calc\(var\(--mark\) \+ var\(--mark-gap\) - 2px\); \}/);
  assert.match(pulls, /\.chips > \.pull-chip:last-child \{ margin-right: calc\(var\(--mark\) \+ var\(--mark-gap\) - 2px\); \}/);
  assert.match(slider, /--arrow-room: calc\(var\(--mark\) \+ var\(--mark-gap\)\);/);
});

test('a workspace’s own marks stay as they were', () => {
  assert.match(sidebar, /\n\.ws-row \.activity\.mini \{ margin: 0 1px; \}/);
  assert.match(sidebar, /\n\.ws-row \.activity\.done\.mini \{ margin: 0 3px 0 3\.5px; \}/);
});

test('the pins are drawn for 12px, not the windows’ 16px icons made smaller', () => {
  state.paneBar = { pins: { row: ['todo', 'notepad'] } };
  const html = rowPinsHtml(/** @type {any} */ ({ id: 'a', wsId: 'w', tags: [] }));
  assert.equal(html.match(/viewBox="0 0 12 12"/g)?.length, 2);
  assert.doesNotMatch(html, /id="window"/);
});

test('the arrow has two sizes: as large as the other marks at a row’s end, small before a name', () => {
  assert.match(ICONS.foldArrow, /class="fold-near" d="M4\.5 3L7\.5 6 4\.5 9"/);
  assert.match(ICONS.foldArrow, /class="fold-end" d="M3\.5 1L8\.5 6 3\.5 11"/);
  assert.match(sidebar, /\n\.fold-end, \.worker-fold \.fold-near \{ display: none; \}\n\.worker-fold \.fold-end \{ display: inline; \}/);
  assert.match(slider, /:is\(\.run-chev, \.win-fold\) \.fold-near \{ display: none; \}/);
  assert.match(slider, /:is\(\.run-chev, \.win-fold\) \.fold-end \{ display: inline; \}/);
});
