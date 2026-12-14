// Tests for the sidebar's filter and groups against the app's state (src/Termilly.Desktop/wwwroot/js/sidebarfilter.js,
// sidebargroups.js): what the filter keeps and counts, what the groups list, and what their menus do.
// Run with: node --test tests/js/sidebargroups.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
const { state, agentChanged } = await import(`${js}/store.js`);
const { AGENT_STATE } = await import(`${js}/constants.js`);
const { HOST } = await import(`${js}/protocol.js`);
const { keepsTab, keepsRemote, setFilter, sidebarFilter, filterMenuItems, filterLineHtml } = await import(`${js}/sidebarfilter.js`);
const { SHOW, KIND, NO_FILTER } = await import(`${js}/sidebarfilterrules.js`);
const { groupsHtml, groupsMenuItems, onGroupClick } = await import(`${js}/sidebargroups.js`);
const { GROUP } = await import(`${js}/sidebargrouprules.js`);

const leaf = (/** @type {string} */ tabId) => ({ kind: 'leaf', tabId });
/** @param {string} id @param {object} more */
function terminal(id, more = {}) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], profile: 'pwsh', ...more });
  state.tabs.set(id, tab);
  return tab;
}
/** @param {string} id @param {string} agentState */
function agent(id, agentState) {
  const tab = terminal(id);
  tab.agent = { state: agentState, at: Date.now(), kind: 'claude', source: 'hooks' };
  agentChanged(tab);
  return tab;
}
const laptop = (/** @type {object[]} */ terminals) => hear(JSON.stringify({ type: HOST.pcList, items: [{ id: 'pc1', name: 'laptop', address: '10.0.0.2', online: true, error: null,
  state: JSON.stringify({ workspaces: [{ id: 'l1', name: 'app', color: '#fff' }], terminals }) }] }));
const labels = (/** @type {any[]} */ items) => items.filter(i => typeof i === 'object' && !i.heading).map(i => `${i.label}:${i.hint ?? ''}:${i.checked}`);

beforeEach(() => {
  state.tabs = new Map();
  state.sidebar = { open: true };
  laptop([]);
  const asks = agent('asks', AGENT_STATE.needsInput), works = agent('works', AGENT_STATE.working), shell = terminal('shell');
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'acme-api', color: '#fff', cwd: 'W:/acme', root: { kind: 'split', dir: 'row', ratio: 0.5, a: leaf(asks.id), b: { kind: 'split', dir: 'row', ratio: 0.5, a: leaf(works.id), b: leaf(shell.id) } } }]);
});

test('the filter keeps this PC\'s and a paired computer\'s terminals by state and kind, and is saved with the sidebar', () => {
  setFilter({ show: SHOW.needs, kind: KIND.any });
  assert.deepEqual(state.sidebar.filter, { show: SHOW.needs, kind: KIND.any });
  assert.deepEqual(['asks', 'works', 'shell'].filter(id => keepsTab(/** @type {any} */ (state.tabs.get(id)))), ['asks']);
  assert.equal(keepsRemote(/** @type {any} */ ({ id: 'p0', ws: 'l1', title: 'x', activity: 'needs' })), true);
  assert.equal(keepsRemote(/** @type {any} */ ({ id: 'p1', ws: 'l1', title: 'x', activity: 'spin' })), false);
  setFilter({ show: SHOW.all, kind: KIND.agents });
  assert.equal(keepsRemote(/** @type {any} */ ({ id: 'p1', ws: 'l1', title: 'x', icon: 'codex' })), true);
  assert.equal(keepsRemote(/** @type {any} */ ({ id: 'p2', ws: 'l1', title: 'x', icon: 'bash' })), false);
  setFilter(NO_FILTER);
  assert.equal(state.sidebar.filter, undefined, 'no filter is nothing saved');
});

test('the filter\'s menu counts every terminal, here and on paired computers, and ticks what is on', () => {
  laptop([{ id: 'p0', ws: 'l1', title: 'x', activity: 'spin', icon: 'codex' }]);
  setFilter({ show: SHOW.working, kind: KIND.any });
  assert.deepEqual(labels(filterMenuItems()), ['Needs you:1:false', 'Working:2:true', 'Done:0:false', 'Agents only:3:false', 'Shells only:1:false']);
  /** @type {any} */ (filterMenuItems().find(i => typeof i === 'object' && i.label === 'Working')).action();
  assert.deepEqual(sidebarFilter(), NO_FILTER, 'picking the one that is on turns it off');
});

test('the line under the bar names the filter and says how many it hides; none without a filter', () => {
  assert.equal(filterLineHtml(), '');
  setFilter({ show: SHOW.needs, kind: KIND.any });
  assert.match(filterLineHtml(), /class="side-chip">Needs you<button data-clear-filter/);
  assert.match(filterLineHtml(), /<span class="side-hidden">2 hidden<\/span>/);
});

test('Waiting for you lists the terminals that need you, with their workspace; an empty group is left out', () => {
  state.sidebar.groups = { shown: [GROUP.waiting, GROUP.ports], folded: [], hideEmpty: true };
  const html = groupsHtml();
  assert.match(html, /data-group-fold="waiting" aria-expanded="true">.*<span>Waiting for you<\/span><i>1<\/i>/);
  assert.match(html, /class="tab-row sg-row" data-group-tab="asks">.*<span class="name">asks<\/span><span class="sg-what">acme-api<\/span>/);
  assert.doesNotMatch(html, /Open ports/);
  state.sidebar.groups.hideEmpty = false;
  assert.match(groupsHtml(), /<span>Open ports<\/span><i>0<\/i>/);
});

test('a folded group is its heading alone, and a click on the heading folds and opens it', () => {
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: true };
  const click = { target: { closest: (/** @type {string} */ sel) => (sel === '[data-group-fold]' ? { getAttribute: () => GROUP.waiting } : null) } };
  assert.equal(onGroupClick(/** @type {any} */ (click)), true);
  assert.deepEqual(state.sidebar.groups?.folded, [GROUP.waiting]);
  assert.doesNotMatch(groupsHtml(), /sg-row/);
  assert.match(groupsHtml(), /aria-expanded="false"/);
  onGroupClick(/** @type {any} */ (click));
  assert.deepEqual(state.sidebar.groups?.folded, []);
  assert.equal(onGroupClick(/** @type {any} */ ({ target: { closest: () => null } })), false, 'a click elsewhere is not a group\'s');
});

test('the groups menu ticks what shows, counts each group, and its ticks change what shows', () => {
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: true };
  assert.deepEqual(labels(groupsMenuItems()), ['Waiting for you:1:true', 'Coming up:0:false', 'Team runs:0:false', 'Open ports:0:false', 'Not committed:0:false', 'Recently closed:0:false', 'Fold all::false', 'Hide when empty::true']);
  const pick = (/** @type {string} */ label) => /** @type {any} */ (groupsMenuItems().find(i => typeof i === 'object' && i.label === label)).action();
  pick('Open ports');
  assert.deepEqual(state.sidebar.groups?.shown, [GROUP.waiting, GROUP.ports]);
  pick('Fold all');
  assert.deepEqual(state.sidebar.groups?.folded, [GROUP.waiting, GROUP.ports]);
  pick('Hide when empty');
  assert.equal(state.sidebar.groups?.hideEmpty, false);
});
