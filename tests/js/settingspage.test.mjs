// Settings as a page over the terminals (js/settings.js, js/settings/page.js; research/mockups/settings-page A): it is
// in front, or waits while the user is elsewhere, until it's closed; the sidebar's Windows group has its row meanwhile.
// Run with: node --test tests/js/settingspage.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

// settings.js measures the count circles' digits as it loads.
Object.assign(globalThis.window, { getComputedStyle: () => ({}) });

const root = '../../src/Termilly.Desktop/wwwroot/';
const js = `${root}js/`;
const read = file => readFileSync(new URL(root + file, import.meta.url), 'utf8').replace(/\r/g, '');
const { state, settingsInFront } = await import(`${js}store.js`);
const { setFront, isCovered } = await import(`${js}panes.js`);
const { layer, body, page, closeSettings, redrawIfShowing, SECTION } = await import(`${js}settings/page.js`);
const { openSettings, toggleSettings } = await import(`${js}settings.js`);
const { windowOf, WINDOW } = await import(`${js}windowlist.js`);
const { groupsHtml } = await import(`${js}sidebargroups.js`);
const { pageInFront } = await import(`${js}teamrows.js`);
const { GROUP } = await import(`${js}sidebargrouprules.js`);

const row = () => /<button class="[^"]*" data-window="settings">.*?<\/button>/.exec(groupsHtml())?.[0] ?? '';
const showGroups = shown => { state.sidebar = { open: true, groups: /** @type {any} */ ({ shown, folded: [], hideEmpty: true, order: [] }) }; };

beforeEach(async () => {
  await closeSettings();
  setFront(null);
  showGroups([GROUP.windows]);
});

test('it covers the terminals, and has a row that names the open section', () => {
  assert.equal(row(), '');
  openSettings(SECTION.terminal);
  assert.equal(layer.hidden, false);
  assert.ok(isCovered() && settingsInFront() && pageInFront());
  assert.match(row(), /win-root focused"/);
  assert.match(row(), /<span class="name">Settings<\/span><span class="sg-what">Terminal<\/span>/);
  assert.match(row(), /data-window-close/);
});

test('a tab’s section goes by the name in the page’s list', () => {
  openSettings(SECTION.appearanceLayout);
  assert.match(row(), /<span class="sg-what">Appearance<\/span>/);
});

test('going to a terminal leaves it, its row brings it back to the same section and place', () => {
  openSettings(SECTION.agents);
  body.scrollTop = 150;
  setFront({ focus() {}, leave() {} });
  assert.equal(layer.hidden, true);
  assert.equal(settingsInFront(), false);
  assert.match(row(), /win-root"/, 'still listed, not marked');
  body.scrollTop = 0;
  windowOf(WINDOW.settings).open();
  assert.ok(settingsInFront());
  assert.equal(page.current, SECTION.agents);
  assert.equal(body.scrollTop, 150);
});

test('what changed while the user was elsewhere is drawn on coming back', () => {
  const section = SECTION.about;
  openSettings(section);
  setFront({ focus() {}, leave() {} });
  body.innerHTML = 'old';
  redrawIfShowing(SECTION.agents);
  windowOf(WINDOW.settings).open();
  assert.equal(body.innerHTML, 'old', 'another section’s news changes nothing here');
  setFront({ focus() {}, leave() {} });
  redrawIfShowing(section);
  windowOf(WINDOW.settings).open();
  assert.notEqual(body.innerHTML, 'old');
});

test('closing it ends the row, from in front or from elsewhere', async () => {
  openSettings(SECTION.agents);
  await windowOf(WINDOW.settings).close();
  assert.equal(state.settingsPage, null);
  assert.equal(isCovered(), false);
  assert.equal(row(), '');
  openSettings(SECTION.agents);
  setFront({ focus() {}, leave() {} });
  await closeSettings();
  assert.equal(row(), '');
  assert.equal(isCovered(), true, 'what covers the terminals now stays');
});

test('the button closes it in front, and brings it back from behind', async () => {
  openSettings(SECTION.agents);
  setFront({ focus() {}, leave() {} });
  await toggleSettings();
  assert.ok(settingsInFront());
  await toggleSettings();
  assert.equal(state.settingsPage, null);
});

test('with the Windows group off, only Settings is listed, while it is open', async () => {
  showGroups([]);
  windowOf(WINDOW.schedules) ?? (await import(`${js}windowlist.js`)).registerWindow(WINDOW.schedules, { label: 'Schedules', icon: '', isOpen: () => true, open() {}, close() {} });
  assert.equal(groupsHtml(), '');
  openSettings(SECTION.agents);
  assert.match(groupsHtml(), /<span>Windows<\/span><i>1<\/i>/);
  assert.equal(groupsHtml().match(/data-window="/g)?.length, 1);
  assert.deepEqual(state.sidebar.groups.shown, [], 'the user’s choice of groups is as it was');
  await closeSettings();
  assert.equal(groupsHtml(), '');
});

test('it stands in the terminals’ place, on the page’s own colours, not over the window', () => {
  const html = read('index.html');
  const workspace = html.slice(html.indexOf('<main id="workspace">'), html.indexOf('</main>'));
  assert.match(workspace, /<section class="settings-layer set-page" id="settings-layer" hidden>/);
  assert.doesNotMatch(workspace, /aria-modal/);
  assert.match(read('css/panes.css'), /:is\(\.ws-layer, \.nw-page, \.set-page\) \{\n {2}position: absolute;/);
  assert.match(read('css/focuschat.css'), /:is\(\.focus-view, \.nw-page, \.set-page\) \{ --page: var\(--bg\);/);
  assert.match(read('css/settingspage.css'), /\.set-page\[hidden\] \{ display: none; \}/);
});

test('the sections and the open one are centred together, side by side', () => {
  const css = read('css/settingspage.css');
  assert.match(css, /\.set-page \.set-nav \{ width: var\(--menu\); margin-left: max\(0px, calc\(\(100% - var\(--menu\) - var\(--gap\) - var\(--measure\)\) \/ 2\)\);/);
  // The column starts at the gap in all three parts; what's left over is on its right.
  for (const part of ['set-head', 'set-tools', 'set-body']) assert.match(css, new RegExp(`\\.set-page \\.${part} \\{[^}]*padding: [^;]* var\\(--gap\\);`), part);
});
