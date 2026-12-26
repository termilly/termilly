// Tests for where Alt+arrows take the focus (src/Termilly.Desktop/wwwroot/js/focusrules.js).
// Run with: node --test tests/js/focusrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIRECTION, nearestOn, windowOn, farWindow, edgeBox } from '../../src/Termilly.Desktop/wwwroot/js/focusrules.js';

const place = (name, left, top, right, bottom, preferred = false) => ({ name, box: { left, top, right, bottom }, preferred });
// The sidebar, two terminals above each other, the Notepad on the top of them, the notification center on the right.
const sidebar = place('sidebar', 0, 0, 200, 600);
const notepad = place('notepad', 206, 0, 794, 200);
const upper = place('upper', 206, 206, 794, 400);
const lower = place('lower', 206, 406, 794, 600);
const inbox = place('inbox', 800, 0, 1000, 600);
const all = [upper, lower, sidebar, notepad, inbox];
const go = (from, direction, places = all) => nearestOn(from.box, places.filter(p => p !== from), direction)?.name ?? null;

test('from the sidebar over the terminals to the notification center and back', () => {
  assert.equal(go(upper, DIRECTION.left), 'sidebar');
  assert.equal(go(upper, DIRECTION.right), 'inbox');
  assert.equal(go(inbox, DIRECTION.left), 'upper');
  assert.equal(go(sidebar, DIRECTION.left), null);
  assert.equal(go(inbox, DIRECTION.right), null);
});

test('up and down go between the terminals and a panel on the top', () => {
  assert.equal(go(lower, DIRECTION.up), 'upper');
  assert.equal(go(upper, DIRECTION.up), 'notepad');
  assert.equal(go(notepad, DIRECTION.down), 'upper');
  assert.equal(go(lower, DIRECTION.down), null);
});

test('of places as near, the terminal last in use wins, in any order', () => {
  const last = { ...lower, preferred: true };
  assert.equal(go(inbox, DIRECTION.left, [upper, last]), 'lower');
  assert.equal(go(inbox, DIRECTION.left, [last, upper]), 'lower');
  // Not over a nearer one.
  const far = place('far', 0, 0, 100, 600, true);
  assert.equal(go(inbox, DIRECTION.left, [far, upper]), 'upper');
});

test('joined panels share a line', () => {
  assert.equal(go(place('a', 200, 0, 500, 600), DIRECTION.left, [place('b', 0, 0, 201, 600)]), 'b');
});

test('windows are told apart by their middles, also over each other', () => {
  const main = place('main', 0, 0, 1000, 600);
  const over = place('over', 100, 100, 500, 500);
  const beside = place('beside', 1100, 0, 1500, 600);
  const under = place('under', 0, 700, 1000, 900);
  const windows = [main, over, beside, under];
  const goWindow = (from, direction) => windowOn(from, windows, direction)?.name ?? null;
  assert.equal(goWindow(main, DIRECTION.left), 'over');
  assert.equal(goWindow(over, DIRECTION.right), 'main');
  assert.equal(goWindow(main, DIRECTION.right), 'beside');
  assert.equal(goWindow(beside, DIRECTION.left), 'main');
  assert.equal(goWindow(main, DIRECTION.down), 'under');
  assert.equal(goWindow(beside, DIRECTION.right), null);
});

test('windows right over each other are all reached, one after another, then the one beside', () => {
  const [main, first, second] = ['main', 'first', 'second'].map(name => place(name, 0, 0, 1000, 600));
  const beside = place('beside', 1000, 0, 2000, 600);
  const windows = [main, first, beside, second];
  const path = (from, direction) => {
    const names = [];
    for (let at = windowOn(from, windows, direction); at; at = windowOn(at, windows, direction)) names.push(at.name);
    return names;
  };
  assert.deepEqual(path(main, DIRECTION.right), ['first', 'second', 'beside']);
  assert.deepEqual(path(second, DIRECTION.left), ['first', 'main']);
  assert.deepEqual(path(main, DIRECTION.left), []);
});

test('past the last window it comes round to the far end', () => {
  const windows = [upper, inbox, sidebar];
  assert.equal(farWindow(inbox, windows, DIRECTION.right), sidebar);
  assert.equal(farWindow(sidebar, windows, DIRECTION.left), inbox);
  assert.equal(farWindow(sidebar, windows, DIRECTION.right), sidebar);
});

test('coming round, the nearest place to the other edge is taken', () => {
  const bounds = { left: 0, top: 0, right: 1000, bottom: 600 };
  const round = (from, direction) => nearestOn(edgeBox(from.box, bounds, direction), all.filter(p => p !== from), direction)?.name ?? null;
  assert.equal(round(inbox, DIRECTION.right), 'sidebar');
  assert.equal(round(sidebar, DIRECTION.left), 'inbox');
  assert.equal(round(notepad, DIRECTION.up), 'lower');
  assert.equal(round(lower, DIRECTION.down), 'notepad');
});

test('windows almost on each other don’t go round for ever', () => {
  const at = x => place(String(x), x, 0, x + 800, 600);
  const windows = [at(0), at(102), at(101), at(100)];
  assert.ok(windows.includes(farWindow(windows[0], windows, DIRECTION.left)));
});
