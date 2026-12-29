// @ts-check
// Tests that a file found in search opens where the user sees it (js/palettefiles.js openFile): a text file in Notepad,
// another in the change preview, on the workspace in front, whichever terminal printed it.
// Run with: node --test tests/js/palettefileopen.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost, hostAnswers } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, findPreview, EVENTS } = await import(`${js}store.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);
const { closePreview } = await import(`${js}preview.js`);
const { TOOL, addTool } = await import(`${js}workspacetoolrules.js`);
const { registerTool } = await import(`${js}workspacetools.js`);
const { openFile, FILE_WHAT } = await import(`${js}palettefiles.js`);

const PLAN = 'D:\\site\\docs\\plan.md', CODE = 'D:\\site\\src\\total.ts', PAGE_FILE = 'D:\\site\\index.html';
hostAnswers({ [PAGE.changesResolve]: m => ({ type: HOST.changesResolved, path: m.text, line: null, error: null, folder: false }) });

registerTool(TOOL.git, /** @type {any} */ ({ label: 'Git', icon: '', name: () => 'Git', lend() {}, giveBack() {}, focus() {}, isOut: () => false, putAway() {}, scrollers: () => [] }));

/** @type {any[]} */
let pages = [];
on(EVENTS.openFilePage, (/** @type {any} */ file) => pages.push(file));
const settled = () => new Promise(resolve => setImmediate(resolve));

/** @type {any} */ let front;
/** @type {any} */ let other;
/** @param {string} id @param {string} wsId */
function terminal(id, wsId) {
  const el = () => globalThis.document.createElement('div');
  const tab = /** @type {any} */ ({ id, wsId, name: id, tags: [], profile: 'pwsh', cwd: 'D:\\', view: { el: el(), body: el(), term: { focus() {}, buffer: { active: { viewportY: 0, baseY: 0, cursorY: 0 } } } } });
  state.tabs.set(id, tab);
  return tab;
}
const space = (/** @type {string} */ id, /** @type {string} */ tabId) => ({ id, name: id, color: '#58a6ff', cwd: null, focusId: tabId, root: { kind: 'leaf', tabId } });
beforeEach(() => {
  closePreview();
  pages = [];
  sentToHost.length = 0;
  state.tabs.clear();
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell' }]);
  state.settings.changes.placement = 'split';
  front = space('front', 'a');
  other = space('other', 'b');
  terminal('a', 'front');
  terminal('b', 'other');
  state.workspaces = [front, other];
  state.activeId = 'front';
});

/** Opens a file the terminal printed. @param {string} path @param {any} tab @param {any} [entry] */
async function open(path, tab, entry) {
  openFile(/** @type {any} */ ({ kind: 'files', what: FILE_WHAT.file, path, text: path, tab, entry }));
  await settled();
}
const previews = () => [front, other].filter(ws => findPreview(ws.root)).map(ws => ws.id);

test('a text file opens in Notepad on the workspace in front, though a terminal of another printed it', async () => {
  await open(PLAN, state.tabs.get('b'));
  assert.deepEqual(pages.map(p => [p.path, p.ws]), [[PLAN, front]]);
  assert.deepEqual([previews(), state.activeId], [[], 'front']);
});

test('what Notepad can’t open shows in the preview on the workspace in front', async () => {
  await open(PLAN, state.tabs.get('b'));
  pages[0].instead();
  await settled();
  assert.deepEqual([previews(), state.activeId], [['front'], 'front']);
});

test('another file shows in the preview on the workspace in front', async () => {
  await open(CODE, state.tabs.get('b'));
  assert.deepEqual([pages, previews(), state.activeId], [[], ['front'], 'front']);
});

test('Git in front of the terminals makes room for the preview beside them', async () => {
  addTool(front, { kind: TOOL.git });
  front.toolFront = 'git';
  await open(CODE, state.tabs.get('b'));
  assert.deepEqual([previews(), front.toolFront], [['front'], undefined]);
});

test('a file on another machine shows beside the terminal that has it', async () => {
  const far = /** @type {any} */ (state.tabs.get('b'));
  far.remoteCwd = '/home/me';
  await open('/home/me/plan.md', far);
  assert.deepEqual([pages, previews(), state.activeId], [[], ['other'], 'other']);
});

test('a closed terminal’s file opens on the workspace in front, and in the file manager with no terminal open', async () => {
  const closed = { id: 'gone', wsId: 'other', profile: 'pwsh', cwd: 'D:\\', tags: [] };
  await open(CODE, closed, {});
  assert.deepEqual(previews(), ['front']);
  closePreview();
  state.tabs.clear();
  front.root = other.root = null;
  await open(CODE, closed, {});
  assert.deepEqual([previews(), sentToHost.filter(m => m.type === PAGE.openPath).map(m => m.path)], [[], [CODE]]);
});

test('a closed terminal’s file doesn’t open through a terminal on another machine', async () => {
  /** @type {any} */ (state.tabs.get('a')).remoteCwd = '/home/me';
  await open(CODE, { id: 'gone', wsId: 'other', profile: 'pwsh', cwd: 'D:\\', tags: [] }, {});
  assert.deepEqual([previews(), sentToHost.filter(m => m.type === PAGE.openPath).map(m => m.path)], [[], [CODE]]);
});

test('a web page still opens in the browser, and the user stays where they are', async () => {
  addTool(front, { kind: TOOL.git });
  front.toolFront = 'git';
  await open(PAGE_FILE, state.tabs.get('b'));
  assert.deepEqual(sentToHost.filter(m => m.type === PAGE.openPage).map(m => m.path), [PAGE_FILE]);
  assert.deepEqual([previews(), front.toolFront], [[], 'git']);
});
