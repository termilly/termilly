// Tests for menutab.js: a title bar button's menu hangs from the bar's edge as a tab of the button (design B,
// research/mockups/menu-blend), on whichever edge the bar is docked, and stays a floating card where it can't.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tabPlacement, hangAsTab, unhangTab, followsBar, watchMenuSize, onBarMoved } from '../../src/Termilly.Desktop/wwwroot/js/menutab.js';
import { SIDE } from '../../src/Termilly.Desktop/wwwroot/js/dom.js';

/**
 * A rectangle as getBoundingClientRect gives it.
 * @param {number} left @param {number} top @param {number} width @param {number} height
 */
const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });

const view = { width: 1600, height: 900 };
const menu = { width: 300, height: 400 };
/** The title bar along the top, 42px tall, and a 30 x 28 button in it. */
const titlebar = rect(0, 0, 1600, 42);

test('below the top bar the menu hangs from its bottom edge, lined up with the button, and the tab reaches it', () => {
  const placed = tabPlacement(rect(200, 7, 30, 28), titlebar, menu, view, SIDE.below);
  assert.deepEqual(placed, { left: 200, top: 41, reach: 7, align: 'start' });
});

test('near the window\'s right edge the menu lines up with the button\'s right side instead', () => {
  const placed = tabPlacement(rect(1500, 7, 30, 28), titlebar, menu, view, SIDE.below);
  assert.deepEqual(placed, { left: 1230, top: 41, reach: 7, align: 'end' });
});

test('docked on the left, the menu opens beside the bar, from its right edge', () => {
  const placed = tabPlacement(rect(10, 100, 30, 28), rect(6, 0, 38, 900), menu, view, SIDE.right);
  assert.deepEqual(placed, { left: 43, top: 100, reach: 4, align: 'start' });
});

test('docked at the bottom, the menu opens above the bar', () => {
  const placed = tabPlacement(rect(200, 862, 30, 28), rect(0, 858, 1600, 36), menu, view, SIDE.above);
  assert.deepEqual(placed, { left: 200, top: 459, reach: 4, align: 'start' });
});

test('a menu with no room against the bar stays a floating card', () => {
  assert.equal(tabPlacement(rect(200, 7, 30, 28), titlebar, { width: 300, height: 880 }, view, SIDE.below), null);
});

test('along the bar a menu may come as close to the window\'s edge as its button, never past the window', () => {
  // A docked bar's first button sits 6px from the edge (1px in Minimal): its menu lines up with it.
  const first = tabPlacement(rect(6, 862, 30, 28), rect(6, 858, 1588, 36), menu, view, SIDE.above);
  assert.deepEqual(first, { left: 6, top: 459, reach: 4, align: 'start' });
  // A button partly out of the window: level with either end, the menu would be too.
  assert.equal(tabPlacement(rect(1566, -10, 30, 28), rect(1562, 0, 38, 900), menu, view, SIDE.left), null);
});

test('the tab reaches exactly to the menu, which sits on whole pixels, even from a button between pixels', () => {
  const placed = tabPlacement(rect(200.5, 7.25, 30, 28), rect(0, 0, 1600, 42.5), menu, view, SIDE.below);
  assert.equal(placed?.top, 42);
  assert.equal(placed.top + 1 - placed.reach, 35.25, 'the tab doesn\'t end at the menu\'s edge');
});

// ---- On the page: stand-ins for a window, the bar, its button and the menu ----

/** A window with listeners and ResizeObservers the tests can fire. */
function fakeWindow(width = 1600, height = 900) {
  const listeners = {};
  const observers = [];
  class ResizeObserver {
    constructor(callback) { this.callback = callback; this.watched = []; observers.push(this); }
    observe(el) { this.watched.push(el); }
    disconnect() { this.watched = []; }
  }
  const view = { innerWidth: width, innerHeight: height, ResizeObserver, addEventListener: (type, fn) => { listeners[type] = fn; } };
  const doc = { defaultView: view, addEventListener: (type, fn) => { listeners[`doc:${type}`] = fn; } };
  doc.createElement = () => fakeElement(rect(0, 0, 0, 0), doc);
  return { view, doc, listeners, observers };
}

/** An element as hangAsTab and the listeners see it: a box (rendered size, maybe between pixels), classes, style. */
function fakeElement(box, doc, { tool = false, bar = null, holds = [] } = {}) {
  const classes = new Set();
  const props = {};
  return {
    classes, props, dataset: {}, ownerDocument: doc,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: k => { delete props[k]; } },
    getBoundingClientRect: () => box,
    offsetWidth: Math.round(box.width), offsetHeight: Math.round(box.height),
    matches: selector => tool && selector === '.tool',
    closest: selector => (!tool || selector === '.titlebar-tools-list' ? null : selector === '.toolbar' ? {} : bar),
    querySelector: selector => (holds.some(c => selector.includes(c)) ? {} : null),
    siblings: [], removed: false,
    after(node) { this.siblings.push(node); },
    remove() { this.removed = true; },
  };
}

test('a menu between whole pixels in size still meets its tab exactly', () => {
  const { doc } = fakeWindow();
  const bar = fakeElement(rect(0, 858, 1600, 36), doc);
  const button = fakeElement(rect(200, 862, 30, 28), doc, { tool: true, bar });
  const menuEl = fakeElement(rect(0, 0, 300, 400.5), doc);
  assert.ok(hangAsTab(menuEl, button, SIDE.above));
  // Its top on a whole pixel (459), its bottom at 859.5: the tab reaches from 862 up to 859.5 less the outline.
  assert.equal(menuEl.style.top, '459px');
  assert.equal(button.props['--tab-gap'], '2.5px');
});

test('a title bar button\'s menu follows the bar even while it floats as a card; other menus don\'t', () => {
  const { doc } = fakeWindow();
  const bar = fakeElement(rect(0, 0, 1600, 42), doc);
  assert.equal(followsBar(fakeElement(rect(200, 7, 30, 28), doc, { tool: true, bar })), true);
  assert.equal(followsBar(fakeElement(rect(200, 7, 30, 28), doc)), false);
  assert.equal(followsBar(null), false);
});

test('a tab menu is placed again when its size changes, until it closes', () => {
  const { doc, observers } = fakeWindow();
  const menuEl = fakeElement(rect(0, 0, 300, 400), doc);
  let placed = 0;
  const stop = watchMenuSize(menuEl, () => { placed += 1; });
  assert.deepEqual(observers[0].watched, [menuEl]);
  observers[0].callback();
  assert.equal(placed, 1);
  stop();
  assert.deepEqual(observers[0].watched, []);
});

test("a title bar button's menu follows when the window resizes or its bar slides, not on every fade", () => {
  const { doc, listeners } = fakeWindow();
  let follows = 0;
  onBarMoved(doc, () => { follows += 1; });
  // Tiles or a list of buttons scrolled under the menu; any other scroll moves no button.
  listeners['doc:scroll']({ target: { matches: () => false } });
  assert.equal(follows, 0);
  listeners['doc:scroll']({ target: { matches: selector => selector === '.titlebar-tools-list' } });
  assert.equal(follows, 1);
  follows = 0;
  // The bar holds the open menu's button: a tab, or a card where there was no room for one.
  const dock = fakeElement(rect(0, 0, 400, 40), doc, { holds: ['.open'] });
  const other = fakeElement(rect(0, 0, 400, 40), doc);
  listeners.resize();
  listeners['doc:transitionend']({ target: dock, propertyName: 'opacity' });
  listeners['doc:transitionend']({ target: other, propertyName: 'transform' });
  assert.equal(follows, 1);
  listeners['doc:transitionend']({ target: dock, propertyName: 'transform' });
  assert.equal(follows, 2);
});

test("the join is a piece of its own over the menu's outline, which a menu that scrolls can't clip, gone on close", () => {
  const { doc } = fakeWindow();
  const bar = fakeElement(rect(0, 0, 1600, 42), doc);
  const button = fakeElement(rect(200, 7, 30, 28), doc, { tool: true, bar });
  const menuEl = fakeElement(rect(0, 0, 300, 400), doc);
  assert.ok(hangAsTab(menuEl, button, SIDE.below));
  const [seam] = menuEl.siblings;
  assert.deepEqual([seam?.style.left, seam?.style.top, seam?.style.width, seam?.style.height], ['201px', '41px', '28px', '1px']);
  unhangTab(menuEl, button);
  assert.equal(seam.removed, true);
});
