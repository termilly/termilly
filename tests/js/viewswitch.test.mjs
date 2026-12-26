// @ts-check
// Tests for the Tiles / Focus switch (js/viewswitch.js): one place at a time, the one picked in Settings or the
// Appearance picker, and a click that changes the open workspace's view.
// Run with: node --test tests/js/viewswitch.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const { state, emit, EVENTS } = await import(`${root}js/store.js`);
const { SETTING_VALUES } = await import(`${root}js/constants.js`);
const { viewSwitchHtml, onViewSwitchClick, toggleWorkspaceView } = await import(`${root}js/viewswitch.js`);
const { isFocusView } = await import(`${root}js/workspaceview.js`);
const { default: LAYOUT } = await import(`${root}js/settings/appearancelayout.js`);
const { LAYOUT_TAB } = await import(`${root}js/themepickerlayout.js`);

const { viewSwitchPlace: PLACE } = SETTING_VALUES;
const { document } = globalThis;
/** Where it's put in as an element, by place. @type {Record<string, any>} */
const HOMES = {
  [PLACE.toolbar]: document.querySelector('#terminal-tools'),
  [PLACE.title]: document.querySelector('#titlebar .tb-left'),
  [PLACE.sidebar]: document.querySelector('#sidebar .side-actions'),
};
const DRAWN = [PLACE.workspace, PLACE.status];

/** @type {any} */ let ws;
/** Each home's calls to put the switch in it. @type {string[]} */
let put = [];
for (const [place, home] of Object.entries(HOMES)) home.prepend = (/** @type {any} */ el) => { el.parentElement = home; put.push(place); };

/** @param {string} place @param {boolean} [slider] */
function pick(place, slider = false) {
  put = [];
  state.settings.interface = { ...state.settings.interface, viewSwitchPlace: place, workspaceSlider: slider };
  emit(EVENTS.settings);
}

beforeEach(() => {
  ws = { id: 'w', name: 'one', color: '#58a6ff', cwd: null, focusId: null, root: null };
  state.workspaces = [ws];
  state.activeId = 'w';
});

test('Settings and the Appearance picker offer every place', () => {
  for (const html of [LAYOUT.html(), LAYOUT_TAB.html]) {
    const choice = html.split('data-setting="interface.viewSwitchPlace"')[1].split('</button></span>')[0];
    assert.deepEqual([...choice.matchAll(/data-value="([a-z]+)"/g)].map(m => m[1]), [...PLACE.all]);
  }
});

test('it is in the place picked and nowhere else', () => {
  for (const place of PLACE.all) {
    pick(place);
    assert.deepEqual([...new Set(put)], DRAWN.includes(place) ? [] : [place], place);
    for (const drawn of DRAWN) assert.equal(!!viewSwitchHtml(drawn, ws), drawn === place, `${place}: ${drawn}`);
  }
});

test('only the open workspace\'s row has it', () => {
  pick(PLACE.workspace);
  assert.equal(viewSwitchHtml(PLACE.workspace, { ...ws, id: 'another' }), '');
});

test('with one workspace at a time there are no rows, so it goes to the Workspaces bar', () => {
  pick(PLACE.workspace, true);
  assert.deepEqual([...new Set(put)], [PLACE.sidebar]);
  pick(PLACE.toolbar);
});

test('a click picks the view, and the shortcut goes from one to the other', () => {
  const on = (/** @type {string | null} */ view) => /** @type {any} */ ({ target: { closest: () => (view ? { getAttribute: () => view } : null) } });
  assert.equal(onViewSwitchClick(on(null)), false);
  assert.equal(onViewSwitchClick(on('focus')), true);
  assert.ok(isFocusView(ws));
  assert.equal(document.body.dataset.view, 'focus');
  toggleWorkspaceView();
  assert.equal(isFocusView(ws), false);
  assert.equal(document.body.dataset.view, 'tiles');
});
