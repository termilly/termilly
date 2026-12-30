// Tests for the sidebar's keys (src/Termilly.Desktop/wwwroot/js/sidebarkeys.js).
// Run with: node --test tests/js/sidebarkeys.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { sidebarKey } = await import('../../src/Termilly.Desktop/wwwroot/js/sidebarkeys.js');

/** What happened, in order. @type {string[]} */
let done = [];
const rows = /** @type {any[]} */ ([]);
const form = { querySelectorAll: () => rows };

/** What stands at a row's end: a workspace's + or its balloon's menu. */
const ROW_BUTTON = 'button:is(.ws-new, .ag-menu)';
/** A row's own button. @param {any} of */
const buttonIn = of => ({ closest: (/** @type {string} */ s) => (s === ROW_BUTTON ? {} : s === 'input, textarea' ? null : of), focus: () => done.push(`focus + of ${of.name}`) });

/** A row; `open` for one that opens and closes, which has a button too. @param {string} name @param {string} tagName @param {boolean} [open] */
function row(name, tagName, open) {
  const el = {
    name, tagName, open, shown: true, disabled: false,
    getClientRects: () => (el.shown ? [{}] : []),
    classList: { contains: () => !!el.open },
    closest: (/** @type {string} */ s) => (s === 'input, textarea' || s === ROW_BUTTON ? null : s.startsWith('.side-open') ? form : el),
    matches: (/** @type {string} */ s) => s !== 'button' || tagName === 'BUTTON',
    querySelector: (/** @type {string} */ s) => (open === undefined || s === '.worker-fold' ? null : s === ROW_BUTTON ? buttonIn(el) : { click: () => { el.open = !el.open; done.push(`fold ${name}`); } }),
    focus: () => done.push(`focus ${name}`), click: () => done.push(`click ${name}`),
  };
  return el;
}
const press = (target, key, more = {}) => sidebarKey(/** @type {any} */ ({ target, key, ...more }), () => done.push('leave'));

beforeEach(() => {
  done = [];
  rows.splice(0, rows.length, row('ws', 'DIV', true), row('tab', 'BUTTON'));
});

test('Up and Down go from row to row and stop at the ends', () => {
  const [ws, tab] = rows;
  assert.ok(press(ws, 'ArrowDown'));
  assert.ok(press(tab, 'ArrowUp'));
  assert.ok(press(tab, 'ArrowDown'));
  assert.ok(press(ws, 'ArrowUp'));
  assert.deepEqual(done, ['focus tab', 'focus ws']);
});

test('rows out of sight are passed over', () => {
  rows.splice(1, 0, Object.assign(row('hidden', 'BUTTON'), { shown: false }));
  press(rows[0], 'ArrowDown');
  assert.deepEqual(done, ['focus tab']);
});

test('Right on an open row goes to its button, Left back, and Enter is the button\'s own', () => {
  const [ws] = rows;
  assert.ok(press(ws, 'ArrowRight'));
  assert.ok(press(buttonIn(ws), 'ArrowLeft'));
  assert.equal(press(buttonIn(ws), 'Enter'), false);
  assert.deepEqual(done, ['focus + of ws', 'focus ws']);
});

test('Left closes an open row, Right opens it', () => {
  const [ws, tab] = rows;
  press(ws, 'ArrowLeft');
  press(ws, 'ArrowLeft');
  press(ws, 'ArrowRight');
  press(tab, 'ArrowRight');
  assert.deepEqual(done, ['fold ws', 'fold ws']);
});

test('Left folds away what a terminal started, Right shows it', () => {
  const lead = row('lead', 'BUTTON');
  let shown = true;
  const arrow = { matches: () => shown, click: () => { shown = !shown; done.push(shown ? 'show' : 'fold'); } };
  lead.querySelector = s => (s === '.worker-fold' ? arrow : null);
  press(lead, 'ArrowRight');
  press(lead, 'ArrowLeft');
  press(lead, 'ArrowLeft');
  press(lead, 'ArrowRight');
  assert.deepEqual(done, ['fold', 'show']);
});

test('Enter and Space go to a workspace; a button does that by itself', () => {
  const [ws, tab] = rows;
  assert.ok(press(ws, 'Enter'));
  assert.ok(press(ws, ' '));
  assert.equal(press(tab, 'Enter'), false);
  assert.deepEqual(done, ['click ws', 'click ws']);
});

test('Escape goes back to the terminal; keys with a modifier are not the sidebar\'s', () => {
  assert.ok(press(rows[0], 'Escape'));
  assert.equal(press(rows[0], 'ArrowDown', { altKey: true }), false);
  assert.deepEqual(done, ['leave']);
});
