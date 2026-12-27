// Tests for resizing Tasks and Activity (src/Termilly.Desktop/wwwroot/js/teamresize.js): the edge there is, the
// pointer, the arrows, the double-click, saving, fitting to the room and a redraw during a drag.
// Run with: node --test tests/js/teamresize.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { wireResize, fitSizes } = await import(`${js}/teamresize.js`);
const { state } = await import(`${js}/store.js`);

const part = (offsetHeight = 0) => {
  const classes = new Set();
  const listeners = /** @type {Record<string, Function>} */ ({});
  return /** @type {any} */ ({
    offsetHeight, clientHeight: 0, hidden: false, style: {}, attributes: {}, classes, listeners,
    ownerDocument: { defaultView: null },
    classList: { contains: (/** @type {string} */ c) => classes.has(c), toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => (on ? classes.add(c) : classes.delete(c)) },
    addEventListener: (/** @type {string} */ type, /** @type {Function} */ fn) => { listeners[type] = fn; },
    removeEventListener: (/** @type {string} */ type) => { delete listeners[type]; },
    setAttribute(/** @type {string} */ name, /** @type {string} */ value) { this.attributes[name] = value; },
    setPointerCapture() {}, focus() {},
  });
};

/** A page 800px high: Map 530, Tasks and Activity 270 open, no terminal. @param {{ terminal?: number }} [more] */
function page({ terminal } = {}) {
  state.teamSizes = {};
  const p = /** @type {Record<string, any>} */ ({
    main: part(), card: part(530), view: part(530), goal: part(), asks: part(), tasks: part(270), activity: part(270),
    terms: part(terminal ?? 0), under: part(270), edge: part(),
  });
  p.main.clientHeight = 800;
  p.terms.hidden = terminal === undefined;
  p.tasks.classes.add('open');
  wireResize(p);
  fitSizes(p, true);
  return p;
}

const event = (/** @type {any} */ more) => ({ button: 0, pointerId: 1, preventDefault() {}, ...more });
/** Presses an edge at y 500; gives what moves and lets go. @param {any} edge */
function press(edge) {
  edge.listeners.pointerdown(event({ clientY: 500 }));
  return {
    to: (/** @type {number} */ clientY) => edge.listeners.pointermove(event({ clientY })),
    end: (/** @type {string} */ how = 'pointerup') => edge.listeners[how](event({})),
  };
}

test('the lists have their edge while one of them is open, on the views that have them', () => {
  const p = page();
  assert.equal(p.edge.hidden, false);
  p.tasks.classes.delete('open');
  fitSizes(p, true);
  assert.equal(p.edge.hidden, false, 'Activity is open');
  p.activity.classes.add('folded');
  fitSizes(p, true);
  assert.equal(p.edge.hidden, true);
  p.tasks.classes.add('open');
  fitSizes(p, false);
  assert.deepEqual([p.edge.hidden, p.under.style.flex], [true, '']);
});

test('dragging the edge up grows the lists and saves when the drag ends', () => {
  const p = page();
  const drag = press(p.edge);
  drag.to(450);
  assert.equal(p.under.style.flex, '0 0 320px');
  assert.deepEqual(state.teamSizes, {});
  drag.end();
  assert.deepEqual(state.teamSizes, { lists: 320 });
  assert.equal(p.under.style.flex, '0 0 320px');
  assert.equal(p.edge.listeners.pointermove, undefined);
});

test('with a terminal the lists grow out of it, down to its least', () => {
  const p = page({ terminal: 200 });
  const drag = press(p.edge);
  drag.to(300);
  drag.end();
  assert.deepEqual(state.teamSizes, { lists: 350 });
});

test('a cancelled pointer ends the drag, and a press without a move saves nothing', () => {
  const p = page();
  press(p.edge).end();
  assert.deepEqual(state.teamSizes, {});
  const drag = press(p.edge);
  drag.to(460);
  drag.end('lostpointercapture');
  assert.deepEqual(state.teamSizes, { lists: 310 });
  assert.equal(p.edge.listeners.pointermove, undefined);
});

test('Up and Down move the edge, a double-click gives the usual height', () => {
  const p = page();
  p.edge.listeners.keydown(event({ key: 'ArrowUp' }));
  assert.deepEqual(state.teamSizes, { lists: 286 });
  p.under.offsetHeight = 286;
  p.edge.listeners.keydown(event({ key: 'ArrowDown' }));
  assert.deepEqual(state.teamSizes, { lists: 270 });
  p.edge.listeners.dblclick();
  assert.deepEqual(state.teamSizes, {});
  assert.equal(p.under.style.flex, '');
});

test('a saved height is fitted to a smaller window and comes back in a larger one', () => {
  const p = page();
  state.teamSizes = { lists: 400 };
  p.main.clientHeight = 500;
  fitSizes(p, true);
  assert.equal(p.under.style.flex, '0 0 300px');
  p.main.clientHeight = 900;
  fitSizes(p, true);
  assert.equal(p.under.style.flex, '0 0 400px');
  assert.deepEqual(state.teamSizes, { lists: 400 });
});

test('the page is watched by its own window, and again by another it moves to', () => {
  const p = page();
  const seen = /** @type {string[]} */ ([]);
  const doc = (/** @type {string} */ name) => ({ defaultView: { ResizeObserver: class { observe() { seen.push(name); } disconnect() { seen.push(`left ${name}`); } } } });
  p.main.ownerDocument = doc('page');
  fitSizes(p, true);
  fitSizes(p, true);
  p.main.ownerDocument = doc('own');
  fitSizes(p, true);
  assert.deepEqual(seen, ['page', 'left page', 'own']);
});

test('a redraw in the middle of a drag keeps its height, and the drag goes on', () => {
  const p = page();
  const drag = press(p.edge);
  drag.to(450);
  fitSizes(p, true);
  assert.equal(p.under.style.flex, '0 0 320px');
  drag.to(440);
  drag.end();
  assert.deepEqual(state.teamSizes, { lists: 330 });
});

test('on the Line, the lists leave the view the height its card keeps', () => {
  const p = page();
  const style = (/** @type {any} */ el) => ({ minHeight: el === p.card ? '230px' : 'auto' });
  p.card.ownerDocument = { defaultView: { getComputedStyle: style } };
  p.main.clientHeight = 500;
  state.teamSizes = { lists: 600 };
  fitSizes(p, true);
  assert.equal(p.under.style.flex, '0 0 270px');
  // At that limit the edge can't move up, so nothing is saved over what you gave it.
  p.view.offsetHeight = 230;
  p.edge.listeners.keydown(event({ key: 'ArrowUp' }));
  const drag = press(p.edge);
  drag.to(440);
  drag.end();
  assert.deepEqual(state.teamSizes, { lists: 600 });
});

test('parts at their usual height keep their least while there is room for it', () => {
  const p = page({ terminal: 200 });
  assert.deepEqual([p.under.style.minHeight, p.terms.style.minHeight], ['110px', '120px']);
  p.tasks.classes.delete('open');
  p.activity.classes.add('folded');
  fitSizes(p, true);
  assert.deepEqual([p.under.style.minHeight, p.terms.style.minHeight], ['', '120px']);
  fitSizes(p, false);
  assert.equal(p.terms.style.minHeight, '');
});
