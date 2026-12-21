// Tests for the sidebar as sliders (Settings › Appearance › Layout, One workspace at a time; js/sidebarslider.js):
// only the open workspace is listed, with where it is among this PC's, and the arrows go to the next one round the end.
// Run with: node --test tests/js/sidebarslider.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const { state } = await import(`${root}js/store.js`);
const { slidersOn, slidersHtml, onSliderClick } = await import(`${root}js/sidebarslider.js`);
const { default: LAYOUT } = await import(`${root}js/settings/appearancelayout.js`);

const look = { mark: () => '', pane: (/** @type {any} */ ws) => `<rows of ${ws.name}>` };
const workspace = (/** @type {string} */ id) => ({ id, name: `ws ${id}`, color: '#58a6ff', cwd: null, focusId: null, root: null });
/** A click on one of the sliders' buttons, as the list gets it. @param {string} attr @param {string} value */
const clickOn = (attr, value) => ({ target: { closest: () => ({ getAttribute: (/** @type {string} */ k) => (k === attr ? value : null) }) } });

state.workspaces.push(workspace('a'), workspace('b'), workspace('c'));
state.activeId = 'b';
state.settings.interface = { ...state.settings.interface, workspaceSlider: true, workspaceAnimation: true };

test('the setting turns the sliders on, and Settings offers it as a switch', () => {
  assert.equal(slidersOn(), true);
  assert.ok(LAYOUT.html().includes('data-setting="interface.workspaceSlider"'));
});

test('only the open workspace is listed, with its place among this PC’s and no computers’ row while none is paired', () => {
  const html = slidersHtml(look);
  assert.match(html, /ws b/);
  assert.doesNotMatch(html, /ws a|ws c/);
  assert.match(html, /2 \/ 3/);
  assert.match(html, /<rows of ws b>/);
  assert.doesNotMatch(html, /data-slide-pc=/);
});

test('the arrows go to the next and previous workspace, round the end, and the terminals slide in from that side', () => {
  slidersHtml(look);
  assert.equal(onSliderClick(clickOn('data-slide-ws', '1')), true);
  assert.equal(state.activeId, 'c');
  assert.match(slidersHtml(look), /sl-pane from-right/);
  assert.doesNotMatch(slidersHtml(look), /from-right/, 'it slides in once');
  onSliderClick(clickOn('data-slide-ws', '1'));
  assert.equal(state.activeId, 'a');
  slidersHtml(look);
  onSliderClick(clickOn('data-slide-ws', '-1'));
  assert.equal(state.activeId, 'c');
  assert.match(slidersHtml(look), /sl-pane from-left/);
});

test('a click elsewhere in the list is not the sliders’', () => {
  assert.equal(onSliderClick({ target: { closest: () => null } }), false);
});

test('the sliders’ arrows are drawn at the chevron’s own size, so they stay sharp', async () => {
  const css = await readFile(new URL(`${root}css/sidebar.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-arrow svg, \.sl-caret svg \{ width: 12px; height: 12px;/);
});
