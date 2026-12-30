// Tests for the height of the groups under the workspaces (src/Termilly.Desktop/wwwroot/js/sidebargroupsize.js): never
// over half the list, the edge by pointer, arrows and double-click, and what is saved.
// Run with: node --test tests/js/sidebargroupsize.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot';
const { keptHeight, wireGroupsSize, LEAST_PX } = await import(`${root}/js/sidebargroupsize.js`);
const { state } = await import(`${root}/js/store.js`);
const css = async (/** @type {string} */ file) => (await readFile(new URL(`${root}/css/${file}`, import.meta.url), 'utf8')).replace(/\r/g, '');

/** @param {object} [more] */
function part(more = {}) {
  const listeners = /** @type {Record<string, Function>} */ ({}), classes = new Set(), vars = /** @type {Record<string, string>} */ ({});
  return /** @type {any} */ ({
    listeners, classes, vars, attributes: {}, scrollTop: 0, offsetHeight: 0, clientHeight: 0,
    style: { setProperty: (/** @type {string} */ k, /** @type {string} */ v) => { vars[k] = v; }, removeProperty: (/** @type {string} */ k) => { delete vars[k]; } },
    classList: { toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => (on ? classes.add(c) : classes.delete(c)) },
    addEventListener: (/** @type {string} */ type, /** @type {Function} */ fn) => { listeners[type] = fn; },
    removeEventListener: (/** @type {string} */ type) => { delete listeners[type]; },
    setAttribute(/** @type {string} */ name, /** @type {string} */ value) { this.attributes[name] = value; },
    setPointerCapture() {}, ...more,
  });
}

/** A list 600px high whose groups take 200. */
function sized() {
  const parts = { list: part({ clientHeight: 600 }), section: part({ offsetHeight: 200 }), edge: part() };
  let left = 0;
  wireGroupsSize(parts, () => { left++; });
  const height = () => parts.section.vars['--groups-height'];
  const drag = (/** @type {number} */ by) => {
    parts.edge.listeners.pointerdown({ button: 0, clientY: 400, pointerId: 1, preventDefault() {} });
    if (by) parts.edge.listeners.pointermove({ clientY: 400 + by });
    parts.edge.listeners.pointerup();
  };
  const press = (/** @type {string} */ key) => parts.edge.listeners.keydown({ key, preventDefault() {} });
  return { ...parts, height, drag, press, left: () => left };
}

beforeEach(() => { state.sidebar = { open: true }; });

test('a height is kept between a heading with a row and half the list; at half none is, so it stays half as the window changes', () => {
  assert.equal(keptHeight(150.4, 300), 150);
  assert.equal(keptHeight(5, 300), LEAST_PX);
  assert.equal(keptHeight(300, 300), undefined);
  assert.equal(keptHeight(900, 300), undefined);
  assert.equal(keptHeight(5, 40), undefined, 'a list too short for the least');
});

test('dragging the edge down makes the groups shorter and saves it; up stops at half', () => {
  const groups = sized();
  groups.drag(50);
  assert.equal(groups.height(), '150px');
  assert.equal(state.sidebar.groupsHeight, 150);
  assert.equal(groups.left(), 1, 'the keys go back to the terminal');
  groups.drag(-350);
  assert.equal(groups.height(), undefined);
  assert.equal('groupsHeight' in state.sidebar, false);
});

test('a press on the edge that goes nowhere changes nothing', () => {
  const groups = sized();
  groups.drag(0);
  assert.equal(groups.height(), undefined);
  assert.equal('groupsHeight' in state.sidebar, false);
});

test('the arrows move the edge, a double-click puts it back', () => {
  const groups = sized();
  groups.press('ArrowDown');
  assert.equal(state.sidebar.groupsHeight, 184);
  groups.press('ArrowUp');
  assert.equal(state.sidebar.groupsHeight, 216);
  groups.press('Enter');
  assert.equal(state.sidebar.groupsHeight, 216);
  groups.edge.listeners.dblclick();
  assert.equal(groups.height(), undefined);
  assert.equal('groupsHeight' in state.sidebar, false);
});

test('a saved height comes back, a damaged one doesn’t', () => {
  state.sidebar.groupsHeight = 120;
  assert.equal(sized().height(), '120px');
  state.sidebar.groupsHeight = /** @type {any} */ ('tall');
  assert.equal(sized().height(), undefined);
  state.sidebar.groupsHeight = 0;
  assert.equal(sized().height(), `${LEAST_PX}px`, 'never so low that they are gone');
});

test('groups shorter than the least say so to a screen reader', () => {
  const groups = sized();
  groups.section.offsetHeight = 37;
  groups.edge.listeners.focus();
  assert.deepEqual(groups.edge.attributes, { 'aria-valuemin': '37', 'aria-valuenow': '37', 'aria-valuemax': '300' });
});

test('scrolled groups have a line over them, whatever group is first', () => {
  const groups = sized();
  groups.section.scrollTop = 10;
  groups.section.listeners.scroll();
  assert.ok(groups.edge.classes.has('scrolled'));
  groups.section.scrollTop = 0;
  groups.section.listeners.scroll();
  assert.ok(!groups.edge.classes.has('scrolled'));
});

test('the workspaces and the groups scroll each on their own, the groups in half the list at most', async () => {
  const [sidebar, groups, page] = await Promise.all([css('sidebar.css'), css('sidebargroups.css'), readFile(new URL(`${root}/index.html`, import.meta.url), 'utf8')]);
  assert.match(sidebar, /\n\.side-spaces \{ [^}]*flex: 1;[^}]*overflow: hidden auto;/);
  assert.match(groups, /\n\.side-groups \{ [^}]*max-height: min\(50%, var\(--groups-height, 50%\)\);[^}]*overflow: hidden auto;/);
  assert.match(groups, /\n\.side-groups-edge\.scrolled::before \{ bottom: 0; \}/, 'a click on a row scrolled to the top is the row’s');
  assert.match(page, /id="ws-list">\s*<div class="side-spaces"><\/div>\s*<div class="side-groups-edge"[^>]*role="separator"[^>]*hidden><\/div>\s*<div class="side-groups" hidden><\/div>/);
});
