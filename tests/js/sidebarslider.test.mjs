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

test('the arrows show while their row is pointed at or has the keys, and stay while one says something needs the user', async () => {
  const css = await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-bar:not\(:hover, :focus-within\) \.sl-step:not\(:has\(\.sl-flag\)\) \{ visibility: hidden; \}/);
});

test('the + on This PC’s row opens New workspace', () => {
  assert.equal(onSliderClick(clickOn('data-slide-new', 'pc')), true);
  assert.equal(state.newWorkspace?.front, true);
  state.newWorkspace = null;
});

test('a click elsewhere in the list is not the sliders’', () => {
  assert.equal(onSliderClick({ target: { closest: () => null } }), false);
});

test('the sliders’ arrows are drawn at the chevron’s own size, so they stay sharp', async () => {
  const css = await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8');
  assert.match(css, /\.sl-arrow svg, \.sl-caret svg \{ width: 12px; height: 12px;/);
});

test('a computer’s row has a + for a new workspace there, This PC’s too', () => {
  const pc = (/** @type {string} */ id, /** @type {string} */ name) => ({ id, name, icon: '', workspaces: [] });
  const computers = [pc(THIS_PC, 'This PC'), pc('desk', 'Desk')];
  assert.match(computerBarHtml(computers[0], 0, computers), /data-slide-new="pc"[^>]*title="New workspace"/);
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

test('the Workspaces bar’s first icon, the logo or the switch, starts 1px after the computer’s icon under it', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, hover, focus] = await Promise.all(['sidebarslider.css', 'titlebarhover.css', 'focusview.css'].map(css));
  const px = (/** @type {string} */ text, /** @type {RegExp} */ pattern) => Number(pattern.exec(text)?.[1]);
  // The browser's own padding of a button, which neither button changes; a computer's drawing starts 1px into its box.
  const buttonPadding = 6, computerInset = 1;
  const computer = px(slider, /\n\.sl-bar \{[^}]*padding: 0 calc\([^;]*\) 0 (\d+)px;/) + px(slider, /\n\.sl-picker \{[^}]*padding: 0 (\d+)px;/) + computerInset;
  const logo = px(hover, /\nbody\[data-toolbar-style="icon"\] \.side-head \{ padding-left: (\d+)px;/)
    + px(hover, /\.side-head > \.titlebar-icon \{[^}]*margin: 2px 3px 0 (-\d+)px;/) + buttonPadding;
  const view = px(await css('sidebar.css'), /\n\.side-head \{[^}]*padding: 0 [^;]* (\d+)px;/)
    + px(focus, /\n\.view-switch \{[^}]*margin: 0 auto 0 (-\d+)px;/) + buttonPadding;
  assert.deepEqual({ logo, view }, { logo: computer + 1, view: computer + 1 });
});

test('lines under the computer and the workspace, none above Coming up, Recently closed and Done; one dragged still shows where it lands', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, groups] = await Promise.all(['sidebarslider.css', 'sidebargroups.css'].map(css));
  assert.match(slider, /\n\.sl-bar \{[^}]*height: var\(--bar-height\);[^}]*border-bottom: 1px solid var\(--side-line\);/);
  assert.match(groups, /\n\.side-groups > \.sg-group \{[^}]*border-top: 1px solid var\(--border\);/);
  assert.doesNotMatch(slider, /\n\.sl-bar\.pc \{[^}]*border/, 'the computer’s row keeps the line all bars have');
  assert.match(slider, /\n\.sl-groups > \.sg-group:where\(\[data-group="coming"\], \[data-group="closed"\], \[data-group="done"\]\) \{ border-top-color: transparent; \}/, 'no stronger than the dragged one’s line');
  assert.ok(slider.indexOf('\n.sl-groups > .sg-group {') < slider.indexOf('\n.sl-groups > .sg-group:where('), 'the groups’ own line colour comes first, so these stay without one');
  const without = groups.indexOf('\n.side-groups > .sg-group:where([data-group="coming"]) { border-top-color: transparent; }');
  assert.ok(without > 0 && without < groups.indexOf('.sg-group.drop-before {'), 'the line where a dragged group lands still shows');
});

test('with one workspace shown every line is lighter; the Quick bar keeps its own look while something is dragged onto it', async () => {
  const slider = (await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8')).replace(/\r/g, '');
  assert.match(slider, /--side-line: color-mix\(in srgb, var\(--border\) 60%, transparent\);/);
  assert.match(slider, /\n\.side-head:has\(\+ \.side-list > \.side-spaces > \.sl-sliders\) \{[^}]*border-bottom-color: var\(--side-line\);/);
  assert.match(slider, /\n\.side-list:has\(> \.side-spaces > \.sl-sliders\) ~ \.side-foot \{ border-top-color: var\(--side-line\); \}/, 'over Captured lines');
  assert.match(slider, /\n\.sl-groups > \.sg-group \{[^}]*border-top-color: var\(--side-line\);/);
  assert.match(slider, /\n\.side-list:has\(> \.side-spaces > \.sl-sliders\) ~ \.qb-row:not\(\.drop\) \{ padding: 6px 7px 6px 12px; border-top-color: var\(--side-line\); \}/);
});

test('the sidebar’s bars are as high as a terminal’s title bar, and the first terminal comes right under them', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, sidebar, panes] = await Promise.all(['sidebarslider.css', 'sidebar.css', 'panes.css'].map(css));
  assert.match(panes, /\n\.pane-header \{[^}]*height: var\(--bar-height\);/);
  assert.match(sidebar, /\n\.side-head \{[^}]*height: var\(--bar-height\);/);
  assert.match(slider, /\n\.sl-bar \{[^}]*height: var\(--bar-height\);/);
  assert.doesNotMatch(slider, /\.side-head[^{]*\{[^}]*height:/, 'no height of its own with one workspace shown');
  assert.doesNotMatch(slider, /\n\.sl-pane \{[^}]*padding-top/);
});

test('in the tree a terminal’s row has 3px above and below its name, as a group’s has; with one workspace shown 1px more below', async () => {
  const sidebar = (await readFile(new URL(`${root}css/sidebar.css`, import.meta.url), 'utf8')).replace(/\r/g, '');
  assert.match(sidebar, /\n\.tab-row \{[^}]*padding: 3px var\(--row-end\) 3px 6px;/);
  assert.doesNotMatch(sidebar, /\.tab-tree \.tab-row \{[^}]*padding-block/);
  const slider = (await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const end = String.raw`calc\(var\(--row-end\) \+ var\(--arrow-room\)\)`;
  assert.match(slider, new RegExp(String.raw`\n\.sl-pane \.tab-tree \.tab-row \{[^}]*padding: 3px ${end} 4px `));
  assert.match(slider, new RegExp(String.raw`\.sg-group \.tab-row\.sg-row \{ padding: 3px ${end} 4px 28px; \}`));
});

test('with one workspace shown the arrow that folds is at a row’s end, a terminal’s, a team run’s and a window’s alike; a heading’s is before its text', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, mark] = await Promise.all(['sidebarslider.css', 'sidebarmark.css'].map(css));
  assert.match(slider, /\n\.sl-pane \{ --edge: 6px; --icon-at: 13px; --child-in: 22px; --name-gap: 5px;/);
  assert.match(slider, /\.sl-pane \.tab-row :is\(\.run-chev, [^{]*\{ position: absolute; top: 0; bottom: 0; right: var\(--row-end\); width: 12px;/);
  assert.match(slider, /\.sg-head > \.ws-chev \{ position: absolute; top: 4px; left: 6px; \}/);
  assert.match(slider, /\.win-fold\.ws-chev \{ right: calc\(var\(--row-end\) - 3px\); left: auto; \}/);
  assert.match(slider, /--logo: 14px; --team-icon: 17px;/);
  assert.match(slider, /\{ --row-end: var\(--bar-end\);/, 'rows end where the Workspaces bar does');
  assert.match(slider, /\n\.sl-pane \.tab-row > \.badge > \.badge-mark \{ max-width: var\(--logo\); max-height: var\(--logo\); \}/);
  assert.match(slider, /\.sl-pane \.tab-row :is\(\.worker-fold, \.run-chev\) svg \{ width: 12px;[^}]*stroke-width: 1\.2;/);
  assert.match(slider, /\n\.sl-pane \.tab-row\.run-row \.run-chev \{[^}]*transform: none;/, 'only the drawing turns, over css/teams.css');
  assert.match(mark, /\.side-list \.sl-pane \.tab-tree \.tab-row \{ --in: 6px; \}/, 'the full row mark starts at the sidebar’s edge');
});

test('an agent another one started is as far in from it in Agents as in its workspace, with the same logo, gap and arrow', async () => {
  const css = (await readFile(new URL(`${root}css/sidebarslider.css`, import.meta.url), 'utf8')).replace(/\r/g, '');
  assert.match(css, /\.sg-group \.tab-row\.sg-row \{ padding: [^;]* 28px; \}/);
  assert.match(css, /\.sg-group \.tab-row\.worker-row \{ padding-left: 50px; \}/, 'the workspace’s 22px more');
  assert.match(css, /\.sg-group \.worker-row > \.badge \{ width: 14px; margin-right: -2px; \}/);
  assert.match(css, /\.sl-groups > \.sg-group \.tab-row :is\(\.worker-fold\[aria-expanded="true"\], \.worker-fold svg\),[^{]*\{ position: absolute;/);
});

test('the Workspaces bar’s icons stand in the same place with every workspace listed as with one', async () => {
  const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const [slider, sidebar] = await Promise.all(['sidebarslider.css', 'sidebar.css'].map(css));
  assert.match(sidebar, /:root \{[^}]*--bar-end: 7px;/);
  assert.match(sidebar, /\n\.side-head \{[^}]*padding: 0 calc\(var\(--side-right\) \+ var\(--bar-end\) - 5px\) 0 12px;/);
  assert.doesNotMatch(slider, /\.side-head[^{]*\{[^}]*padding/, 'no padding of its own with one workspace shown');
});
