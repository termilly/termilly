// @ts-check
// Tests for a workspace whose terminals are all away (js/awaylayout.js, drawn by js/panes.js): its layout as outlines.
// Run with: node --test tests/js/awaylayout.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { awayLayout } = await import(`${js}awaylayout.js`);
const { renderWorkspace } = await import(`${js}panes.js`);

/** @type {string[]} */ let done;
const parts = {
  split: (/** @type {any} */ node, /** @type {any} */ a, /** @type {any} */ b) => ({ dir: node.dir, a, b }),
  toFront: (/** @type {any} */ tab) => done.push(`front ${tab.id}`),
  putBack: (/** @type {any} */ tab) => done.push(`back ${tab.id}`),
  backLabel: 'Back to the workspace',
};
/** @param {string} id @param {object} more */
function terminal(id, more) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], profile: 'pwsh', ...more });
  state.tabs.set(id, tab);
  return tab;
}
const leaf = (/** @type {string} */ tabId) => ({ kind: 'leaf', tabId });
const split = (/** @type {any} */ a, /** @type {any} */ b) => ({ kind: 'split', dir: 'row', ratio: 0.5, a, b });
const group = (/** @type {string[]} */ ...ids) => ({ kind: 'tabs', active: ids[0], items: ids.map(leaf) });
/** A place's name, where it says it is, and its two buttons. @param {any} place */
const read = place => {
  const [go, back] = place.children;
  return { name: go.children[1].text, where: go.children[2].text, go, back };
};

beforeEach(() => {
  done = [];
  state.tabs.clear();
  terminal('one', { detached: true });
  terminal('two', { detached: true });
  terminal('three', { setAside: 1 });
});

test('each terminal has an outline at its place in the layout, saying where it is', () => {
  const drawn = /** @type {any} */ (awayLayout(split(leaf('one'), leaf('three')), parts));
  assert.equal(drawn.dir, 'row');
  assert.equal(read(drawn.a.children[0]).name, 'one');
  assert.equal(read(drawn.a.children[0]).where, 'In its own window');
  assert.equal(read(drawn.b.children[0]).where, 'Hidden');
});

test('a click brings a window to the front, or shows a hidden terminal; the arrow puts either back', () => {
  const drawn = /** @type {any} */ (awayLayout(split(leaf('one'), leaf('three')), parts));
  const inWindow = read(drawn.a.children[0]), hidden = read(drawn.b.children[0]);
  inWindow.go.click();
  inWindow.back.click();
  hidden.go.click();
  hidden.back.click();
  assert.deepEqual(done, ['front one', 'back one', 'back three', 'back three']);
  assert.equal(inWindow.back.title, 'Back to the workspace');
  assert.equal(hidden.back.title, 'Show');
});

test('a tab group is one outline with all its terminals', () => {
  const drawn = /** @type {any} */ (awayLayout(group('one', 'two'), parts));
  assert.deepEqual(drawn.children.map((/** @type {any} */ p) => read(p).name), ['one', 'two']);
});

test('a renamed terminal is renamed in its outline', () => {
  const place = /** @type {any} */ (awayLayout(leaf('one'), parts)).children[0];
  place.isConnected = true;
  const tab = /** @type {any} */ (state.tabs.get('one'));
  tab.name = 'renamed';
  emit(EVENTS.tab, tab);
  assert.equal(read(place).name, 'renamed');
});

/** The outlines a workspace is drawn with. @param {object} more */
function drawnWith(more) {
  for (const tab of state.tabs.values()) tab.view = /** @type {any} */ ({ el: globalThis.document.createElement('div'), body: globalThis.document.createElement('div'), term: {} });
  const ws = /** @type {any} */ ({ id: 'w1', name: 'one', color: '#58a6ff', cwd: null, focusId: null, root: split(leaf('one'), group('two', 'three')), ...more });
  state.workspaces = [ws];
  state.activeId = ws.id;
  const from = made.length;
  renderWorkspace(ws);
  return made.slice(from).filter(el => el.className.startsWith('away-slot')).length;
}

test('a workspace draws the outlines only while every terminal is away, in Tiles and in Focus', () => {
  assert.equal(drawnWith({}), 2);
  assert.equal(drawnWith({ view: 'focus' }), 2);
  /** @type {any} */ (state.tabs.get('one')).detached = false;
  assert.equal(drawnWith({}), 0);
});

test('a click on an outline has seen what its terminal wanted, and gives it the keyboard', () => {
  let focused = 0;
  const from = made.length;
  drawnWith({});
  const tab = /** @type {any} */ (state.tabs.get('one'));
  tab.attention = true;
  tab.view.term = { focus: () => { focused++; } };
  made.slice(from).find(el => el.className === 'away-go').click();
  assert.equal(tab.attention, false);
  assert.equal(focused, 1);
});
