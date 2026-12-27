// @ts-check
// Tests for animated resizing (src/Termilly.Desktop/wwwroot/js/layoutmotion.js): when the layout in front changes, the
// terminals' boxes slide from their old places to their new ones over their cells, new ones fade in, and their
// terminals are held from fitting until every box has got there.
// Run with: node --test tests/js/layoutmotion.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

let reducedMotion = false;
globalThis.matchMedia = /** @type {any} */ (() => ({ matches: reducedMotion }));
const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { planMoves, slideFrames, moveLayout, isMoving, finishMoves, onLayoutSettled } = await import(`${js}layoutmotion.js`);
const { state } = await import(`${js}store.js`);

/** @param {number} left @param {number} top @param {number} width @param {number} height */
const rect = (left, top, width, height) => ({ left, top, width, height });

test('boxes that moved slide, new ones fade in, and those that stayed are left alone', () => {
  const before = new Map([['a', rect(0, 0, 400, 300)], ['b', rect(400, 0, 400, 300)], ['c', rect(0, 300, 800, 100)]]);
  const after = new Map([['a', rect(0, 0, 800, 300)], ['c', rect(0, 300, 800, 100)], ['d', rect(0, 0, 10, 10)]]);
  const { slides, fresh } = planMoves(before, after);
  assert.deepEqual(slides.map(s => s.box), ['a']);
  assert.deepEqual(fresh, ['d']);
});

test('half a pixel of difference is no move', () => {
  const { slides } = planMoves(new Map([['a', rect(0, 0, 100, 100)]]), new Map([['a', rect(0.3, 0, 100.2, 100)]]));
  assert.equal(slides.length, 0);
});

test('a box moves from its old place to its new one, measured from inside what it is positioned in', () => {
  assert.deepEqual(slideFrames(rect(110, 60, 400, 300), rect(110, 60, 800, 300), { left: 100, top: 50 }), [
    { left: '10px', top: '10px', width: '400px', height: '300px' },
    { left: '10px', top: '10px', width: '800px', height: '300px' },
  ]);
});

/** A layer in front holding boxes whose places `layout` sets, and the animations they're given. */
function layerWith(/** @type {Record<string, ReturnType<typeof rect>>} */ places) {
  const animations = /** @type {any[]} */ ([]);
  const parent = { getBoundingClientRect: () => rect(0, 0, 1000, 500), clientLeft: 0, clientTop: 0 };
  const boxes = Object.fromEntries(Object.keys({ a: 1, b: 1, c: 1 }).map(id => [id, {
    id, style: /** @type {Record<string, string>} */ ({ removeProperty(/** @type {string} */ name) { delete this[name]; } }),
    classList: { contains: (/** @type {string} */ c) => c === 'pane' }, offsetParent: parent, parentElement: parent,
    getBoundingClientRect: () => places[id],
    contains(/** @type {any} */ el) { return el === this; },
    closest: () => layer,
    animate(/** @type {any[]} */ frames, /** @type {any} */ timing) {
      const listeners = /** @type {Record<string, Function[]>} */ ({});
      // As the browser's: its events come a moment later, never while finishMoves runs.
      const animation = { box: id, frames, timing, addEventListener: (/** @type {string} */ type, /** @type {Function} */ f) => (listeners[type] ??= []).push(f), cancel() {}, fireLate: () => listeners.cancel?.forEach(f => f()) };
      animations.push(animation);
      return animation;
    },
  }]));
  const shown = new Set(Object.keys(places));
  const layer = /** @type {any} */ ({ classList: { contains: (/** @type {string} */ c) => c === 'active' }, querySelectorAll: () => [...shown].map(id => boxes[id]),
    parentElement: { classList: { contains: () => false } }, getAnimations: () => [] });
  return { layer, boxes, animations, shown, places };
}

test('closing a terminal: the one left grows over its cell, held from fitting until it gets there, then fitted', () => {
  state.settings.interface.layoutAnimation = true;
  let fitted = 0;
  onLayoutSettled(() => fitted++);
  const { layer, boxes, animations, shown, places } = layerWith({ a: rect(0, 0, 500, 500), b: rect(500, 0, 500, 500) });
  moveLayout(layer, () => { shown.delete('b'); places.a = rect(0, 0, 1000, 500); });
  assert.deepEqual(animations.map(a => a.box), ['a']);
  assert.equal(boxes.a.style.position, 'absolute');
  assert.equal(boxes.a.style.width, '1000px', 'it ends where its cell is');
  assert.ok(isMoving(boxes.a));
  assert.equal(fitted, 0);
  finishMoves();
  assert.equal(boxes.a.style.position, undefined, 'back in its cell');
  assert.ok(!isMoving(boxes.a));
  assert.equal(fitted, 1);
});

test('a new terminal fades in while the others make room', () => {
  state.settings.interface.layoutAnimation = true;
  const { layer, animations, shown, places } = layerWith({ a: rect(0, 0, 1000, 500) });
  moveLayout(layer, () => { shown.add('b'); places.a = rect(0, 0, 500, 500); places.b = rect(500, 0, 500, 500); });
  assert.deepEqual(animations.map(a => [a.box, Object.keys(a.frames[0])[0]]), [['a', 'left'], ['b', 'opacity']]);
  finishMoves();
});

test('with the setting off, or the system asking for less motion, nothing moves', () => {
  for (const [on, reduced] of [[false, false], [true, true]]) {
    state.settings.interface.layoutAnimation = on;
    reducedMotion = reduced;
    const { layer, animations, places } = layerWith({ a: rect(0, 0, 500, 500) });
    let changed = false;
    moveLayout(layer, () => { changed = true; places.a = rect(0, 0, 1000, 500); });
    assert.ok(changed);
    assert.equal(animations.length, 0);
  }
  reducedMotion = false;
  state.settings.interface.layoutAnimation = true;
});

test('a second change while boxes move measures them back in their cells, and the first move\'s late event changes nothing', () => {
  state.settings.interface.layoutAnimation = true;
  const { layer, boxes, animations, shown, places } = layerWith({ a: rect(0, 0, 500, 500), b: rect(500, 0, 250, 500), c: rect(750, 0, 250, 500) });
  moveLayout(layer, () => { shown.delete('c'); places.b = rect(500, 0, 500, 500); });
  /** @type {string | undefined} */
  let seen = 'not measured';
  moveLayout(layer, () => { seen = boxes.b.style.position; shown.delete('b'); places.a = rect(0, 0, 1000, 500); });
  assert.equal(seen, undefined, 'b was back in its cell before the second change');
  animations[0].fireLate();
  assert.equal(boxes.a.style.position, 'absolute', 'the late event of b\'s move leaves a\'s alone');
  assert.ok(isMoving(boxes.a));
  finishMoves();
});

test('a tab group drawn anew is known by a terminal it still holds: it slides, not fades in', () => {
  state.settings.interface.layoutAnimation = true;
  const { layer, boxes, animations, shown, places } = layerWith({ a: rect(0, 0, 500, 500), b: rect(500, 0, 500, 500), c: rect(0, 0, 500, 500) });
  const group = (/** @type {any[]} */ ...panes) => ({ ...panes[0], classList: { contains: () => false }, querySelectorAll: () => panes, style: { removeProperty() {} } });
  const first = group(boxes.a, boxes.c);
  layer.querySelectorAll = () => [first, boxes.b];
  moveLayout(layer, () => {
    // Drawn anew, and its first terminal set aside: the one left still knows it.
    const redrawn = group(boxes.c);
    layer.querySelectorAll = () => [redrawn];
    shown.delete('b');
    places.c = rect(0, 0, 1000, 500);
  });
  assert.deepEqual(animations.map(a => Object.keys(a.frames[0])[0]), ['left']);
  finishMoves();
});

test('nothing moves in a workspace still zooming in, or covered by a team run\'s page', () => {
  state.settings.interface.layoutAnimation = true;
  for (const covered of [false, true]) {
    const { layer, animations, places } = layerWith({ a: rect(0, 0, 500, 500) });
    if (covered) layer.parentElement = { classList: { contains: (/** @type {string} */ c) => c === 'page-in-front' } };
    else layer.getAnimations = () => [{}];
    moveLayout(layer, () => { places.a = rect(0, 0, 1000, 500); });
    assert.equal(animations.length, 0);
  }
});

test('a redraw asked for while boxes move waits until they get there, once; with none moving it runs at once', async () => {
  const { afterMoves } = await import(`${js}layoutmotion.js`);
  state.settings.interface.layoutAnimation = true;
  const { layer, shown, places } = layerWith({ a: rect(0, 0, 500, 500), b: rect(500, 0, 500, 500) });
  moveLayout(layer, () => { shown.delete('b'); places.a = rect(0, 0, 1000, 500); });
  let drawn = 0;
  const draw = () => drawn++;
  afterMoves(draw);
  afterMoves(draw);
  assert.equal(drawn, 0, 'not while the terminals move');
  finishMoves();
  assert.equal(drawn, 1, 'once, when they got there');
  afterMoves(draw);
  assert.equal(drawn, 2);
});

test('the others wait at their old places for a closed terminal on its way out, and not otherwise', () => {
  state.settings.interface.layoutAnimation = true;
  for (const wait of [undefined, 140]) {
    const { layer, animations, shown, places } = layerWith({ a: rect(0, 0, 500, 500), b: rect(500, 0, 500, 500) });
    moveLayout(layer, () => { shown.delete('b'); places.a = rect(0, 0, 1000, 500); }, wait);
    assert.equal(animations[0].timing.delay, wait ?? 0);
    assert.equal(animations[0].timing.fill, 'backwards');
    finishMoves();
  }
});
