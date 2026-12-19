// Tests for resizing Tasks and Activity (src/Termilly.Desktop/wwwroot/js/teamresize.js): the edges there are, the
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

/** A page 800px high: Map 340, Tasks 270, Activity 190 open, no terminal. @param {{ terminal?: number }} [more] */
function page({ terminal } = {}) {
  state.teamSizes = {};
  const p = /** @type {Record<string, any>} */ ({
    main: part(), card: part(340), view: part(340), goal: part(), asks: part(), tasks: part(270), activity: part(190),
    terms: part(terminal ?? 0), tasksTop: part(), tasksLow: part(), activityEdge: part(),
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

test('Tasks has its upper edge without a terminal, its lower one with; folded parts and other views have none', () => {
  const without = page();
  assert.deepEqual([without.tasksTop.hidden, without.tasksLow.hidden, without.activityEdge.hidden], [false, true, false]);
  const shown = page({ terminal: 200 });
  assert.deepEqual([shown.tasksTop.hidden, shown.tasksLow.hidden], [true, false]);
  shown.tasks.classes.delete('open');
  shown.activity.classes.add('folded');
  fitSizes(shown, true);
  assert.deepEqual([shown.tasksTop.hidden, shown.tasksLow.hidden, shown.activityEdge.hidden], [true, true, true]);
  fitSizes(without, false);
  assert.deepEqual([without.tasksTop.hidden, without.activityEdge.hidden, without.tasks.style.flex], [true, true, '']);
});

test('dragging the upper edge up grows Tasks and saves when the drag ends', () => {
  const p = page();
  const drag = press(p.tasksTop);
  drag.to(450);
  assert.equal(p.tasks.style.flex, '0 0 320px');
  assert.deepEqual(state.teamSizes, {});
  drag.end();
  assert.deepEqual(state.teamSizes, { tasks: 320 });
  assert.equal(p.tasks.style.flex, '0 0 320px');
  assert.equal(p.tasksTop.listeners.pointermove, undefined);
});

test('the lower edge grows Tasks downwards, out of the terminal', () => {
  const p = page({ terminal: 200 });
  const drag = press(p.tasksLow);
  drag.to(550);
  drag.end();
  assert.deepEqual(state.teamSizes, { tasks: 320 });
});

test('a cancelled pointer ends the drag, and a press without a move saves nothing', () => {
  const p = page();
  press(p.activityEdge).end();
  assert.deepEqual(state.teamSizes, {});
  const drag = press(p.activityEdge);
  drag.to(460);
  drag.end('lostpointercapture');
  assert.deepEqual(state.teamSizes, { activity: 230, tasks: 230 });
  assert.equal(p.activityEdge.listeners.pointermove, undefined);
});

test('Up and Down move the edge, a double-click gives the usual height', () => {
  const p = page();
  p.tasksTop.listeners.keydown(event({ key: 'ArrowUp' }));
  assert.deepEqual(state.teamSizes, { tasks: 286 });
  p.tasks.offsetHeight = 286;
  p.tasksTop.listeners.keydown(event({ key: 'ArrowDown' }));
  assert.deepEqual(state.teamSizes, { tasks: 270 });
  p.tasksTop.listeners.dblclick();
  assert.deepEqual(state.teamSizes, {});
  assert.equal(p.tasks.style.flex, '');
});

test('saved heights are fitted to a smaller window and come back in a larger one', () => {
  const p = page();
  state.teamSizes = { tasks: 400, activity: 200 };
  p.main.clientHeight = 600;
  fitSizes(p, true);
  assert.deepEqual([p.tasks.style.flex, p.activity.style.flex], ['0 0 310px', '0 0 90px']);
  p.main.clientHeight = 900;
  fitSizes(p, true);
  assert.deepEqual([p.tasks.style.flex, p.activity.style.flex], ['0 0 400px', '0 0 200px']);
  assert.deepEqual(state.teamSizes, { tasks: 400, activity: 200 });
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
  const drag = press(p.tasksTop);
  drag.to(450);
  fitSizes(p, true);
  assert.equal(p.tasks.style.flex, '0 0 320px');
  drag.to(440);
  drag.end();
  assert.deepEqual(state.teamSizes, { tasks: 330 });
});

test('on the Line, Activity leaves the view the height its card keeps', () => {
  const p = page({ terminal: 200 });
  p.tasks.classes.delete('open');
  p.tasks.offsetHeight = 0;
  const style = (/** @type {any} */ el) => ({ minHeight: el === p.card ? '230px' : 'auto' });
  p.card.ownerDocument = { defaultView: { getComputedStyle: style } };
  p.main.clientHeight = 500;
  state.teamSizes = { activity: 600 };
  fitSizes(p, true);
  assert.equal(p.activity.style.flex, '0 0 150px');
  // At that limit the edge can't move up, so nothing is saved over what you gave it.
  Object.assign(p.view, { offsetHeight: 230 });
  p.activity.offsetHeight = 150;
  p.terms.hidden = true;
  p.activityEdge.listeners.keydown(event({ key: 'ArrowUp' }));
  const drag = press(p.activityEdge);
  drag.to(440);
  drag.end();
  assert.deepEqual(state.teamSizes, { activity: 600 });
});

test('parts at their usual height keep their least while there is room for it', () => {
  const p = page({ terminal: 200 });
  assert.deepEqual([p.tasks.style.minHeight, p.terms.style.minHeight], ['110px', '120px']);
  p.tasks.classes.delete('open');
  fitSizes(p, true);
  assert.deepEqual([p.tasks.style.minHeight, p.terms.style.minHeight], ['', '120px']);
  fitSizes(p, false);
  assert.equal(p.terms.style.minHeight, '');
});
