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

test('a row is the name with its caret, then the arrows round the count', async () => {
  const bar = /** @type {string} */ (/<div class="sl-bar[^"]*">([\s\S]*?)<\/div>/.exec(slidersHtml(look))?.[1]);
  const order = [...bar.matchAll(/class="(sl-picker|sl-step|side-btn sl-arrow back|sl-count|side-btn sl-arrow)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['sl-picker', 'sl-step', 'side-btn sl-arrow back', 'sl-count', 'side-btn sl-arrow']);
  assert.match(bar, /<span class="sl-caret">[\s\S]*?<\/span><\/button>/, 'the caret ends the name’s button');
  const css = await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-picker \{[^}]*flex: 0 1 auto;/, 'the name’s button is only as wide as the name, so the caret follows it');
  assert.match(css, /\.sl-step \{[^}]*margin-left: auto;/, 'the arrows and the count go to the right');
  assert.match(css, /\.sl-picker \{[^}]*white-space: nowrap;/, 'a long name is cut short, never wrapped');
});

test('the workspace’s row has a + at its end, shown while pointed at, for a new terminal there', async () => {
  const bar = /** @type {string} */ (/<div class="sl-bar[^"]*">([\s\S]*?)<\/div>/.exec(slidersHtml(look))?.[1]);
  const order = [...bar.matchAll(/class="(sl-picker|side-btn sl-new|sl-step)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['sl-picker', 'sl-step', 'side-btn sl-new']);
  assert.match(bar, /data-slide-new="ws"[^>]*title="New terminal, agent or team run here"/);
  const css = await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-new \{[^}]*visibility: hidden;/, 'its room is kept, so the arrows stay put');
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

test('This PC’s row has no +, another computer’s offers a new workspace there', () => {
  const pc = (/** @type {string} */ id, /** @type {string} */ name) => ({ id, name, icon: '', workspaces: [] });
  const computers = [pc(THIS_PC, 'This PC'), pc('desk', 'Desk')];
  assert.doesNotMatch(computerBarHtml(computers[0], 0, computers), /sl-new/);
  assert.match(computerBarHtml(computers[1], 1, computers), /data-slide-new="pc"[^>]*title="New workspace on Desk"/);
});

test('a workspace being set up is a place of its own after this PC’s, not a row under the open one’s terminals', () => {
  state.activeId = 'b';
  state.newWorkspace = { front: true };
  const html = slidersHtml(look);
  assert.match(html, /class="sl-picker"[^>]*>\s*<span class="ws-name">New workspace<\/span>/);
  assert.match(html, /4 \/ 4/);
  assert.doesNotMatch(html, /rows of|sl-pane|sl-new|data-ws=/, 'no terminals, no + and no workspace’s menu');
  state.newWorkspace = { front: false };
  const left = slidersHtml(look);
  assert.match(left, /ws b/);
  assert.match(left, /2 \/ 4/);
  assert.doesNotMatch(left, /New workspace/, 'the arrows and the list go back to it');
  state.newWorkspace = null;
  assert.match(slidersHtml(look), /2 \/ 3/);
});

test('from the workspace being set up the arrows go on round this PC’s, and the pane slides in', () => {
  state.activeId = 'c';
  slidersHtml(look);
  state.newWorkspace = { front: true };
  slidersHtml(look);
  onSliderClick(clickOn('data-slide-ws', '-1'));
  state.newWorkspace = { front: false };
  assert.equal(state.activeId, 'c');
  assert.match(slidersHtml(look), /sl-pane from-left/);
  state.newWorkspace = { front: true };
  onSliderClick(clickOn('data-slide-ws', '1'));
  assert.equal(state.activeId, 'a');
  state.newWorkspace = null;
});

test('the sidebar’s list adds no row of its own for it while the sliders are on', async () => {
  const js = await readFile(new URL(`${root}js/sidebar.js`, import.meta.url), 'utf8');
  assert.doesNotMatch(js, /slidersHtml\(SLIDER_LOOK\) \+ newWorkspaceDraftHtml/);
});

test('the Workspaces bar’s first icon, the logo or the switch, starts where the computer’s icon under it does', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, hover, focus] = await Promise.all(['sidebarslider.css', 'titlebarhover.css', 'focusview.css'].map(css));
  const px = (/** @type {string} */ text, /** @type {RegExp} */ pattern) => Number(pattern.exec(text)?.[1]);
  // The browser's own padding of a button, which neither button changes; a computer's drawing starts 1px into its box.
  const buttonPadding = 6, computerInset = 1;
  const computer = px(slider, /\n\.sl-bar \{[^}]*padding: 0 calc\([^;]*\) 0 (\d+)px;/) + px(slider, /\n\.sl-picker \{[^}]*padding: 0 (\d+)px;/) + computerInset;
  const logo = px(slider, /\nbody\[data-toolbar-style="icon"\] \.side-head:has\(\+ \.side-list \.sl-bar\.pc\) \{ padding-left: (\d+)px; \}/)
    + px(hover, /\.side-head > \.titlebar-icon \{[^}]*margin: 2px 3px 0 (-\d+)px;/) + buttonPadding;
  const view = px(slider, /\n\.side-head:has\(\+ \.side-list \.sl-bar\.pc\) \{ padding-left: (\d+)px; \}/)
    + px(focus, /\n\.view-switch \{[^}]*margin: 0 auto 0 (-\d+)px;/) + buttonPadding;
  assert.deepEqual({ logo, view }, { logo: computer, view: computer });
});

test('lines under the computer and the workspace, none above Coming up; the other groups keep theirs, also while one is dragged', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, groups] = await Promise.all(['sidebarslider.css', 'sidebargroups.css'].map(css));
  assert.match(slider, /\n\.sl-bar \{[^}]*height: 30px;[^}]*border-bottom: 1px solid var\(--border\);/);
  assert.match(groups, /\n\.side-list > \.sg-group \{[^}]*border-top: 1px solid var\(--border\);/);
  const without = groups.indexOf('\n.side-list > .sg-group:where([data-group="coming"]) { border-top-color: transparent; }');
  assert.ok(without > 0 && without < groups.indexOf('.sg-group.drop-before {'), 'the line where a dragged group lands still shows');
});

test('a terminal’s row has 3px above and below its name, in a workspace as in a group', async () => {
  const sidebar = (await readFile(new URL(`${root}css/sidebar.css`, import.meta.url), 'utf8')).replace(/\r/g, '');
  assert.match(sidebar, /\n\.tab-row \{[^}]*padding: 3px var\(--row-end\) 3px 6px;/);
  assert.doesNotMatch(sidebar, /\.tab-tree \.tab-row \{[^}]*padding-block/);
});

test('with one workspace shown its rows leave room for one arrow, a terminal’s and a team run’s alike', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, mark] = await Promise.all(['sidebarslider.css', 'sidebarmark.css'].map(css));
  assert.match(slider, /\n\.sl-pane \{ --edge: 6px; --icon-at: 20px; --arrow-gap: 5px; --child-in: 25px; --name-gap: 3px;/);
  assert.match(slider, /--logo: 14px; --team-icon: 17px;/);
  assert.match(slider, /\n\.sl-pane \.tab-row > \.badge > \.badge-mark \{ max-width: var\(--logo\); max-height: var\(--logo\); \}/);
  assert.match(slider, /\.sl-pane \.tab-row :is\(\.worker-fold, \.run-chev\) svg \{ width: 12px;[^}]*stroke-width: 1\.2;/);
  assert.match(slider, /\n\.sl-pane \.tab-row\.run-row \.run-chev \{[^}]*transform: none;/, 'only the drawing turns, over css/teams.css');
  assert.match(mark, /\.side-list \.sl-pane \.tab-tree \.tab-row \{ --in: 6px; \}/, 'the full row mark starts at the sidebar’s edge');
});
