// A click in the notification center shows the terminal it goes to in the sidebar too (src/Termilly.Desktop/wwwroot/js/
// sidebarreveal.js): its folded workspace opens, and whatever else folds its row away.
// Run with: node --test tests/js/sidebarreveal.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, on, EVENTS } = await import(`${js}/store.js`);
const { WORKSPACE_VIEW } = await import(`${js}/workspaceview.js`);
const { showInSidebar, arriveFromInbox } = await import(`${js}/sidebarreveal.js`);

let drawn = 0;
on(EVENTS.sidebar, () => { drawn++; });

const leaf = (/** @type {string} */ tabId) => ({ kind: 'leaf', tabId });
const both = { kind: 'split', dir: 'row', ratio: 0.5, a: leaf('lead'), b: leaf('child') };

beforeEach(() => {
  const tabs = [{ id: 'lead', wsId: 'w2', tags: [] }, { id: 'child', wsId: 'w2', tags: [], openedBy: 'lead' }, { id: 'front', wsId: 'w1', tags: [] }];
  state.tabs = /** @type {any} */ (new Map(tabs.map(t => [t.id, t])));
  state.workspaces = /** @type {any} */ ([{ id: 'w1', focusId: 'front', root: leaf('front'), collapsed: true }, { id: 'w2', focusId: 'lead', root: both, collapsed: true }]);
  state.activeId = 'w1';
  state.sidebar = /** @type {any} */ ({ open: true });
  drawn = 0;
});

const tab = (/** @type {string} */ id) => /** @type {any} */ (state.tabs.get(id));
const folded = () => state.workspaces.map((/** @type {any} */ w) => !!w.collapsed);

test('the terminal’s folded workspace opens, the others stay as they are', () => {
  showInSidebar(tab('lead'));
  assert.deepEqual(folded(), [true, false]);
  assert.equal(drawn, 1);
});

test('This PC opens when it is folded', () => {
  state.sidebar.localFolded = true;
  showInSidebar(tab('lead'));
  assert.equal(state.sidebar.localFolded, undefined);
});

test('a terminal folded away under the one that started it shows; going to the starter leaves it folded', () => {
  tab('lead').workersFolded = true;
  showInSidebar(tab('lead'));
  assert.equal(tab('lead').workersFolded, true);
  showInSidebar(tab('child'));
  assert.equal(tab('lead').workersFolded, undefined);
});

test('with its row in sight already, nothing is drawn again', () => {
  state.workspaces[1].collapsed = false;
  showInSidebar(tab('child'));
  assert.equal(drawn, 0);
});

test('one in a window of its own, or in no workspace, changes nothing', () => {
  tab('lead').detached = true;
  showInSidebar(tab('lead'));
  showInSidebar(/** @type {any} */ ({ id: 'scratch', wsId: null }));
  assert.deepEqual(folded(), [true, true]);
  assert.equal(drawn, 0);
});

test('going there from the notification center opens the workspace and picks the terminal', () => {
  arriveFromInbox(tab('child'));
  assert.deepEqual(folded(), [true, false]);
  assert.equal(state.activeId, 'w2');
  assert.equal(state.workspaces[1].focusId, 'child');
});

test('in Focus, what one in a window of its own started folds its own', () => {
  const ws = state.workspaces[1];
  Object.assign(ws, { view: WORKSPACE_VIEW.focus, root: { kind: 'split', dir: 'row', ratio: 0.5, a: both, b: leaf('grandchild') } });
  state.tabs.set('grandchild', /** @type {any} */ ({ id: 'grandchild', wsId: 'w2', tags: [], openedBy: 'child' }));
  tab('lead').detached = true;
  tab('child').workersFolded = true;
  showInSidebar(tab('grandchild'));
  assert.equal(tab('child').workersFolded, undefined);
});
