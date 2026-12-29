// Tests for the right-click menu of search's Files (src/Termilly.Desktop/wwwroot/js/palettefiles.js, palette.js): a file,
// folder or web address opens, shows in its folder and gives its path from there.
// Run with: node --test tests/js/palettefilemenu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sentToHost, copied, menuShape, clickMenuRow, closeMenus, rightClick, row, hostAnswers } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { HOST, PAGE } = await import(`${js}/protocol.js`);
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { receiveFromHost } = await import(`${js}/host.js`);
const { openPalette, closePalette, isPaletteOpen, PALETTE_VIEW } = await import(`${js}/palette.js`);

const FILE = 'D:\\notes\\docs\\faq.md';
const FOLDER = 'D:\\notes\\docs';
const WEB = 'https://example.com/guide';
const results = /** @type {any} */ (globalThis.document.getElementById('pal-results'));
const openedPaths = () => sentToHost.filter(m => m.type === PAGE.openPath).map(m => m.path);

hostAnswers({ [PAGE.changesResolve]: m => ({ type: HOST.changesResolved, path: m.text, line: null, error: null, folder: m.text === FOLDER }) });

/** Opens search's Files on what a closed terminal printed, and right-clicks the row with this path. @param {string} path */
async function rightClickOn(path) {
  closeMenus();
  closePalette();
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell' }]);
  const entries = [{ id: 'closed', name: 'closed', profile: 'pwsh', closedAt: 1, lines: [`saved ${FILE}`, `in ${FOLDER}`, `see ${WEB}`] }];
  const show = () => { openPalette({ filter: PALETTE_VIEW.files }); receiveFromHost({ type: HOST.history, entries }); };
  show();
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  show(); // the paths are looked up now
  const rows = results.innerHTML.split('role="option"').slice(1);
  const index = rows.findIndex((/** @type {string} */ html) => html.includes(`>${path}<`));
  assert.ok(index >= 0, `${path} is listed`);
  results.dispatch('contextmenu', rightClick({ '.res': row({ index: String(index) }) }));
}

test('a file opens, shows in its folder, and its path is copied with the search still open', async () => {
  await rightClickOn(FILE);
  assert.deepEqual(menuShape(), ['Open the file', 'Open its folder', '-', 'Copy path']);
  clickMenuRow('Copy path');
  assert.deepEqual([copied.at(-1), isPaletteOpen()], [FILE, true]);
  await rightClickOn(FILE);
  clickMenuRow('Open its folder');
  assert.deepEqual([openedPaths().at(-1), isPaletteOpen()], [FILE, false]);
});

test('Open the file closes the search and opens a text file in Notepad', async () => {
  /** @type {string[]} */
  const opened = [];
  on(EVENTS.openFilePage, (/** @type {any} */ file) => opened.push(file.path));
  await rightClickOn(FILE);
  clickMenuRow('Open the file');
  assert.deepEqual([opened, isPaletteOpen()], [[FILE], false]);
});

test('a folder opens itself', async () => {
  await rightClickOn(FOLDER);
  assert.deepEqual(menuShape(), ['Open the folder', '-', 'Copy path']);
  clickMenuRow('Open the folder');
  assert.equal(openedPaths().at(-1), FOLDER);
});

test('a web address opens in the browser and is copied as an address', async () => {
  await rightClickOn(WEB);
  assert.deepEqual(menuShape(), ['Open in browser', '-', 'Copy address']);
  clickMenuRow('Copy address');
  assert.equal(copied.at(-1), WEB);
});

test('a right-click beside the rows shows no menu', async () => {
  await rightClickOn(FILE);
  closeMenus();
  results.dispatch('contextmenu', rightClick({}));
  assert.deepEqual(menuShape(), []);
});

test('a right-click on another kind of row leaves the selection where it was', () => {
  closeMenus();
  closePalette();
  const closed = (/** @type {string} */ id, /** @type {number} */ closedAt) => ({ id, name: id, profile: 'pwsh', closedAt, lines: ['PS D:\\>'] });
  openPalette({ filter: PALETTE_VIEW.closed });
  receiveFromHost({ type: HOST.history, entries: [closed('first', 2), closed('second', 1)] });
  const preview = /** @type {any} */ (globalThis.document.getElementById('pal-preview'));
  const shown = preview.innerHTML;
  assert.match(shown, /first/);
  results.dispatch('contextmenu', rightClick({ '.res': row({ index: '1' }) }));
  assert.equal(preview.innerHTML, shown);
  assert.deepEqual(menuShape(), []);
});

test('a menu opened from search shows over it', () => {
  const css = readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/menus.css', import.meta.url), 'utf8');
  assert.match(css, /\.palette-layer:not\(\[hidden\]\) ~ \.popover \{ z-index: 3100; \}/);
});
