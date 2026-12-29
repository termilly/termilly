// @ts-check
// Tests for the Tiles / Focus switch (js/viewswitch.js): it's in the Workspaces bar, with no setting for its place, and
// a click changes the open workspace's view.
// Run with: node --test tests/js/viewswitch.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const { document } = globalThis;
const home = /** @type {any} */ (document.querySelector('#sidebar .side-actions'));
/** What was put first in the Workspaces bar. @type {any[]} */
const put = [];
home.prepend = (/** @type {any} */ el) => { el.parentElement = home; put.push(el); };

const { state, emit, EVENTS } = await import(`${root}js/store.js`);
const { SETTING_VALUES } = await import(`${root}js/constants.js`);
const { toggleWorkspaceView } = await import(`${root}js/viewswitch.js`);
const { setWorkspaceView } = await import(`${root}js/panes.js`);
const { isFocusView } = await import(`${root}js/workspaceview.js`);
const { default: LAYOUT } = await import(`${root}js/settings/appearancelayout.js`);
const { LAYOUT_TAB } = await import(`${root}js/themepickerlayout.js`);

const theSwitch = made.find(el => el.className === 'view-switch');
/** @type {any} */ let ws;

beforeEach(() => {
  ws = { id: 'w', name: 'one', color: '#58a6ff', cwd: null, focusId: null, root: null };
  state.workspaces = [ws];
  state.activeId = 'w';
  emit(EVENTS.workspaces);
});

test('it is in the Workspaces bar, with every view', () => {
  assert.deepEqual([...new Set(put)], [theSwitch]);
  assert.deepEqual([...theSwitch.innerHTML.matchAll(/data-ws-view="(\w+)"/g)].map(m => m[1]), ['tiles', 'focus', 'agentic']);
});

test('Agentic shows one terminal at a time as Focus does, and the shortcut goes from it to Tiles', () => {
  setWorkspaceView(ws, 'agentic');
  assert.equal(ws.view, 'agentic');
  assert.ok(isFocusView(ws));
  assert.equal(document.body.dataset.view, 'focus');
  assert.match(theSwitch.innerHTML, /data-ws-view="focus" class=""/);
  assert.match(theSwitch.innerHTML, /data-ws-view="agentic" class="on"/);
  setWorkspaceView(ws, 'focus');
  assert.equal(ws.view, 'focus');
  setWorkspaceView(ws, 'agentic');
  toggleWorkspaceView();
  assert.equal(ws.view, undefined);
});

test('another computer’s workspace has no Agentic', () => {
  ws.remote = 'pc2';
  emit(EVENTS.workspaces);
  assert.doesNotMatch(theSwitch.innerHTML, /agentic/);
});

test('its place is no setting', () => {
  for (const html of [LAYOUT.html(), LAYOUT_TAB.html]) assert.doesNotMatch(html, /viewSwitchPlace/);
  assert.equal('viewSwitchPlace' in SETTING_VALUES, false);
});

test('a click picks the view, and the shortcut goes from one to the other', () => {
  const on = (/** @type {string | null} */ view) => ({ target: { closest: () => (view ? { getAttribute: () => view } : null) } });
  theSwitch.dispatch('click', on(null));
  assert.equal(isFocusView(ws), false);
  theSwitch.dispatch('click', on('focus'));
  assert.ok(isFocusView(ws));
  assert.equal(document.body.dataset.view, 'focus');
  assert.match(theSwitch.innerHTML, /data-ws-view="focus" class="on"/);
  toggleWorkspaceView();
  assert.equal(isFocusView(ws), false);
  assert.equal(document.body.dataset.view, 'tiles');
});
