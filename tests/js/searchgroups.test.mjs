// @ts-check
// Tests for the search window's groups (src/Termilly.Desktop/wwwroot/js/searchgrouprules.js, searchgroups.js, palette.js):
// what each result is listed under, in what order, folding, more of a group, and the list under the logo's tiles.
// Run with: node --test tests/js/searchgroups.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
/** @type {(text: string) => void} */
let hear = () => {};
/** @type {any} */ (globalThis.window).external.receiveMessage = (/** @type {any} */ fn) => { hear = fn; };
const { HOST } = await import(`${js}/protocol.js`);
const { state } = await import(`${js}/store.js`);
const { groupsOf } = await import(`${js}/searchgrouprules.js`);
const { openPalette, closePalette, isPaletteOpen, PALETTE_VIEW } = await import(`${js}/palette.js`);

const page = /** @type {any} */ (globalThis.document);
const text = (/** @type {string} */ id) => page.getElementById(id)?.innerHTML ?? '';
const list = page.getElementById('pal-results'), bar = page.getElementById('titlebar');
const side = made.find((/** @type {any} */ el) => el.className === 'search-side');
const HOUR = 3600e3;
const NOON = new Date(2026, 11, 29, 12).getTime();
const closed = (/** @type {string} */ id, /** @type {string | null} */ wsId, /** @type {object} */ more = {}) =>
  ({ id, name: id, profile: 'pwsh', wsId, wsName: wsId, closedAt: NOON - HOUR, lines: ['x'], ...more });
/** @param {string} html */
const heads = html => [...html.matchAll(/res-head-name">([^<]+)<.*?res-count">([^<]+)</g)].map(m => `${m[1]}: ${m[2]}`);
const titles = () => [...text('pal-results').matchAll(/res-title">(?:<mark>)?([^<]+)/g)].map(m => m[1]);
/** What a press on something with this in its dataset gives. @param {string} attribute @param {string} name @param {string} value */
const on = (attribute, name, value) => ({ closest: (/** @type {string} */ sel) => (sel === `[${attribute}]` ? { dataset: { [name]: value } } : null) });

/** @type {any} */ let api;
/** @type {any} */ let site;
beforeEach(() => {
  closePalette();
  api = { id: 'api', name: 'Api', color: '#58a6ff', cwd: 'D:\\api' };
  site = { id: 'site', name: 'Site', color: '#7ee787', cwd: 'D:\\site' };
  state.workspaces = [site, api];
  state.activeId = 'api';
  state.tabs.clear();
  state.profiles = /** @type {any} */ ([{ id: 'pwsh', name: 'PowerShell' }]);
  state.settings.interface.searchGroups = 'workspace';
  delete page.body.dataset.toolbarForm;
  globalThis.matchMedia = /** @type {any} */ (() => ({ matches: false, addEventListener() {} }));
});
/** @param {object[]} entries @param {{ query?: string, filter?: string }} [how] */
function open(entries, { query = '', filter = PALETTE_VIEW.closed } = {}) {
  openPalette({ filter, query });
  hear(JSON.stringify({ type: HOST.history, entries }));
}
const KINDS = ['files', 'open', 'closed', 'conversations', 'workspaces'];
const found = () => ({
  open: [{ kind: 'open', tab: { id: 't', profile: 'pwsh', tags: [] }, ws: site, rank: 3 }],
  closed: [
    { kind: 'closed', entry: closed('a', 'api'), profile: { name: 'PowerShell' }, rank: 3 },
    { kind: 'closed', entry: closed('b', 'gone', { closedAt: NOON - 24 * HOUR, agentKind: 'codex', agentSession: 'session-b' }), rank: 3 },
    { kind: 'closed', entry: closed('c', null, { closedAt: NOON - 72 * HOUR }), rank: 3 },
  ],
  conversations: [
    { kind: 'conversations', info: { agent: 'claude', folder: 'd:/api.worktrees/task', lastAt: NOON } },
    { kind: 'conversations', info: { agent: 'claude', folder: 'D:\\api2', lastAt: null } },
  ],
  files: [], workspaces: [{ kind: 'workspaces', ws: api }],
});
const grouped = (/** @type {string} */ by, /** @type {object} */ more = {}) =>
  groupsOf(/** @type {any} */ (found()), { by, kinds: KINDS, now: NOON, ...more }).map((/** @type {any} */ g) => `${g.title}: ${g.count}`);

test('by workspace: the current one first, then as in the sidebar, then those that are gone, and what has none', () => {
  assert.deepEqual(grouped('workspace'), ['Api: 2', 'Site: 1', 'gone: 1', 'No workspace: 2', 'Workspaces: 1']);
});

test('by agent or shell, by day, by status and by nothing', () => {
  assert.deepEqual(grouped('agent'), ['PowerShell: 2', 'Codex: 1', 'Terminal: 1', 'Claude Code: 2', 'Workspaces: 1']);
  assert.deepEqual(grouped('day'), ['Today: 3', 'Yesterday: 1', 'Earlier: 2', 'Workspaces: 1']);
  assert.deepEqual(grouped('status'), ['Open terminals: 1', 'Recently closed: 3', 'Past conversations: 2', 'Workspaces: 1']);
  assert.deepEqual(grouped('none'), [': 6', 'Workspaces: 1']);
});

test('with text typed the group with the best match is first', () => {
  const some = { open: [], closed: [
    { kind: 'closed', entry: closed('named', 'site'), rank: 0 }, { kind: 'closed', entry: closed('printed', 'api'), rank: 2.5 }] };
  const order = (/** @type {boolean} */ searching) => groupsOf(/** @type {any} */ (some), { by: 'workspace', kinds: KINDS, searching }).map((/** @type {any} */ g) => g.title);
  assert.deepEqual(order(false), ['Api', 'Site']);
  assert.deepEqual(order(true), ['Site', 'Api']);
});

test('a long group shows its first results and brings more, a folded one none, and rows leave out their workspace', () => {
  open([...Array.from({ length: 7 }, (_, i) => closed(`api${i}`, 'api')), closed('site0', 'site')]);
  assert.deepEqual(heads(text('pal-results')), ['Api: 7', 'Site: 1']);
  assert.deepEqual(titles(), ['api0', 'api1', 'api2', 'api3', 'site0']);
  assert.match(text('pal-results'), /Show 3 more/);
  assert.doesNotMatch(text('pal-results'), /res-where/);
  list.dispatch('click', { target: on('data-more-group', 'moreGroup', 'ws:api') });
  assert.equal(titles().length, 8);
  assert.doesNotMatch(text('pal-results'), /Show \d/);
  list.dispatch('click', { target: on('data-fold-group', 'foldGroup', 'ws:api') });
  assert.deepEqual(titles(), ['site0']);
  list.dispatch('click', { target: on('data-fold-group', 'foldGroup', 'ws:site') });
  assert.doesNotMatch(text('pal-results'), /Nothing/, 'folded is not empty');
});

test('by status it is the list it was, with each row’s workspace', () => {
  state.settings.interface.searchGroups = 'status';
  open(Array.from({ length: 12 }, (_, i) => closed(`api${i}`, 'api')));
  assert.deepEqual(heads(text('pal-results')), ['Recently closed: 12']);
  assert.equal(titles().length, 12);
  assert.match(text('pal-results'), /res-where">· api</);
});

test('beside the tiles a click in their list shows one group, or all again', () => {
  page.body.dataset.toolbarForm = 'tiles';
  globalThis.matchMedia = /** @type {any} */ (() => ({ matches: true, addEventListener() {} }));
  open([closed('api0', 'api'), closed('site0', 'site')]);
  assert.deepEqual(heads(side.innerHTML), ['Everything: 2', 'Api: 1', 'Site: 1']);
  side.dispatch('click', { target: on('data-only-group', 'onlyGroup', 'ws:site') });
  assert.deepEqual(titles(), ['site0']);
  assert.match(side.innerHTML, /search-side-row on" data-only-group="ws:site"/);
  side.dispatch('click', { target: on('data-only-group', 'onlyGroup', 'all') });
  assert.equal(titles().length, 2);
});

test('the row picked stays listed and picked when newer ones push it past the first of its group', () => {
  const six = Array.from({ length: 6 }, (_, i) => closed(`api${i}`, 'api'));
  open(six);
  list.dispatch('click', { target: { closest: (/** @type {string} */ sel) => (sel === '.res' ? { dataset: { index: '3' } } : null) } });
  hear(JSON.stringify({ type: HOST.history, entries: [closed('new0', 'api'), closed('new1', 'api'), ...six] }));
  assert.deepEqual(titles(), ['new0', 'new1', 'api0', 'api1', 'api2', 'api3']);
  assert.match(text('pal-preview'), /api3/);
});

test('more of a group comes after what is listed, also when the row picked had it list more', () => {
  const many = Array.from({ length: 100 }, (_, i) => closed(`api${i}`, 'api'));
  open(many.slice(50));
  list.dispatch('click', { target: { closest: (/** @type {string} */ sel) => (sel === '.res' ? { dataset: { index: '0' } } : null) } });
  hear(JSON.stringify({ type: HOST.history, entries: many })); // api50, picked, is the 51st now
  assert.equal(titles().length, 51);
  list.dispatch('click', { target: on('data-more-group', 'moreGroup', 'ws:api') });
  assert.equal(titles().length, 91);
});

test('a workspace picked stays picked when a group before it folds', () => {
  open([closed('api0', 'api'), closed('api1', 'api')], { filter: PALETTE_VIEW.all });
  list.dispatch('click', { target: { closest: (/** @type {string} */ sel) => (sel === '.res' ? { dataset: { index: '2' } } : null) } });
  assert.match(text('pal-preview'), /Switch to workspace/);
  const before = text('pal-preview');
  list.dispatch('click', { target: on('data-fold-group', 'foldGroup', 'ws:api') });
  assert.equal(text('pal-preview'), before);
});

test('a day with a better match goes first while searching', () => {
  const some = { closed: [{ kind: 'closed', entry: closed('named', 'api', { closedAt: NOON - 24 * HOUR }), rank: 0 }, { kind: 'closed', entry: closed('printed', 'api'), rank: 2.5 }] };
  assert.deepEqual(groupsOf(/** @type {any} */ (some), { by: 'day', kinds: KINDS, searching: true, now: NOON }).map((/** @type {any} */ g) => g.title), ['Yesterday', 'Today']);
});

test('another filter shows all groups again', () => {
  page.body.dataset.toolbarForm = 'tiles';
  globalThis.matchMedia = /** @type {any} */ (() => ({ matches: true, addEventListener() {} }));
  open([closed('api0', 'api'), closed('site0', 'site')]);
  side.dispatch('click', { target: on('data-only-group', 'onlyGroup', 'ws:site') });
  page.getElementById('pal-filters').dispatch('click', { target: on('data-filter', 'filter', 'workspaces') });
  assert.deepEqual(titles(), ['Site', 'Api']);
});

test('Go to keeps its plain heading and lists all it did', () => {
  open(Array.from({ length: 12 }, (_, i) => closed(`api${i}`, 'api')), { filter: PALETTE_VIEW.go });
  assert.match(text('pal-results'), /<div class="res-group">Go to<span>15<\/span><\/div>/);
  assert.doesNotMatch(text('pal-results'), /res-head"|Show \d/);
  assert.doesNotMatch(text('pal-filters'), /res-by/);
});

test('a press in the tiles’ empty room or their list keeps the search open; one on a button closes it', () => {
  page.body.dataset.toolbarForm = 'tiles';
  globalThis.matchMedia = /** @type {any} */ (() => ({ matches: true, addEventListener() {} }));
  open([closed('api0', 'api')]);
  let kept = 0;
  const press = (/** @type {string[]} */ inside) => bar.dispatch('mousedown', { button: 1, preventDefault: () => { kept++; }, target: { closest: (/** @type {string} */ sel) => (inside.some(s => sel.includes(s)) ? {} : null) } });
  press([]);
  press(['.search-side', 'button']);
  assert.deepEqual([isPaletteOpen(), kept], [true, 2]);
  press(['button']);
  assert.equal(isPaletteOpen(), false);
});
