// Tests for the sidebar as sliders (Settings › Appearance › Layout, One workspace at a time; js/sidebarslider.js):
// only the open workspace is listed, with where it is among this PC's, and the arrows go to the next one round the end.
// Run with: node --test tests/js/sidebarslider.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const { state } = await import(`${root}js/store.js`);
const { slidersOn, slidersHtml, onSliderClick, barMenuTarget, computerBarHtml } = await import(`${root}js/sidebarslider.js`);
const { THIS_PC } = await import(`${root}js/machines.js`);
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

test('a row is the name with its caret, then the arrows round the count at its end', async () => {
  const bar = /** @type {string} */ (/<div class="sl-bar[^"]*">([\s\S]*?)<\/div>/.exec(slidersHtml(look))?.[1]);
  const order = [...bar.matchAll(/class="(sl-picker|sl-step|side-btn sl-arrow back|sl-count|side-btn sl-arrow)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['sl-picker', 'sl-step', 'side-btn sl-arrow back', 'sl-count', 'side-btn sl-arrow']);
  assert.match(bar, /<span class="sl-caret">[\s\S]*?<\/span><\/button>/, 'the caret ends the name’s button');
  const css = await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-picker \{[^}]*flex: 0 1 auto;/, 'the name’s button is only as wide as the name, so the caret follows it');
  assert.match(css, /\.sl-step \{[^}]*margin-left: auto;/, 'the arrows and the count go to the row’s end');
});

test('the workspace’s row has a + after its name, shown while pointed at, for a new terminal there', async () => {
  const bar = /** @type {string} */ (/<div class="sl-bar[^"]*">([\s\S]*?)<\/div>/.exec(slidersHtml(look))?.[1]);
  const order = [...bar.matchAll(/class="(sl-picker|side-btn sl-new|sl-step)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['sl-picker', 'side-btn sl-new', 'sl-step']);
  assert.match(bar, /data-slide-new="ws"[^>]*title="New terminal, agent or team run here"/);
  const css = await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-new \{[^}]*display: none;/);
  assert.match(css, /\.sl-bar:hover \.sl-new/);
});

test('a right click anywhere on a row is its name’s, but not on its +', () => {
  const picker = { id: 'picker' };
  const bar = { querySelector: (/** @type {string} */ q) => (q === '.sl-picker' ? picker : null) };
  const on = (/** @type {string | null} */ hit) => ({ target: { closest: (/** @type {string} */ q) => (q === '.sl-bar' ? bar : q === '.sl-new' ? hit : null) } });
  assert.equal(barMenuTarget(/** @type {any} */ (on(null))), picker);
  assert.equal(barMenuTarget(/** @type {any} */ (on('plus'))), null);
  assert.equal(barMenuTarget(/** @type {any} */ ({ target: { closest: () => null } })), null);
});

test('a click elsewhere in the list is not the sliders’', () => {
  assert.equal(onSliderClick({ target: { closest: () => null } }), false);
});

test('the sliders’ arrows are drawn at the chevron’s own size, so they stay sharp', async () => {
  const css = await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-arrow svg, \.sl-caret svg \{ width: 12px; height: 12px;/);
});

test('with Show only on, every workspace that has a match is listed under its name, and a click on a name opens it', () => {
  const kept = (/** @type {any} */ ws) => (ws.id === 'b' ? '' : `<rows of ${ws.name}>`);
  state.sidebar.filter = { show: 'needs', kind: 'any' };
  try {
    const html = slidersHtml({ mark: () => '', pane: kept });
    assert.match(html, /sl-sliders/, 'the sliders stay');
    assert.match(html, /<rows of ws a>/);
    assert.match(html, /<rows of ws c>/);
    assert.doesNotMatch(html, /<span class="ws-name">ws b<\/span><\/button>/, 'no heading for a workspace with no match');
    assert.match(html, /class="sa-ws" data-slide-open data-ws="a"/);
    assert.equal(onSliderClick({ target: { closest: () => ({ getAttribute: (/** @type {string} */ k) => (k === 'data-slide-open' ? '' : null), dataset: { ws: 'a' } }) } }), true);
    assert.equal(state.activeId, 'a');
  } finally {
    state.sidebar.filter = undefined;
  }
});

test('with no filter, only the open workspace is listed, as before', () => {
  assert.doesNotMatch(slidersHtml(look), /sa-ws/);
});

test('This PC’s row has no +, another computer’s offers a new workspace there', () => {
  const pc = (/** @type {string} */ id, /** @type {string} */ name) => ({ id, name, icon: '', workspaces: [] });
  const computers = [pc(THIS_PC, 'This PC'), pc('desk', 'Desk')];
  assert.doesNotMatch(computerBarHtml(computers[0], 0, computers), /sl-new/);
  assert.match(computerBarHtml(computers[1], 1, computers), /data-slide-new="pc"[^>]*title="New workspace on Desk"/);
});
