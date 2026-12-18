// Tests for what's in a workspace out of sight (src/Termilly.Desktop/wwwroot/js/workspacelayer.js).
// Run with: node --test tests/js/workspacelayer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inHiddenWorkspace, switchDirection, bringToFront, stopLeaving, FROM } from '../../src/Termilly.Desktop/wwwroot/js/workspacelayer.js';

const inLayer = (active, parentId) => /** @type {any} */ ({
  closest: () => ({ classList: { contains: name => name === 'active' && active }, parentElement: { id: parentId } }),
});

test('a terminal in a workspace behind another is out of sight; in the one in front it isn\'t', () => {
  assert.equal(inHiddenWorkspace(inLayer(false, 'workspace')), true);
  assert.equal(inHiddenWorkspace(inLayer(true, 'workspace')), false);
});

test('a layer lent to a team run\'s page shows there, and a window of its own has no layer', () => {
  assert.equal(inHiddenWorkspace(inLayer(false, 'run-page')), false);
  assert.equal(inHiddenWorkspace(/** @type {any} */ ({ closest: () => null })), false);
});

/** A layer as bringToFront needs it: its classes and its data-from. @param {string[]} classes */
const layer = (...classes) => {
  const names = new Set(classes);
  return /** @type {any} */ ({
    names,
    dataset: {},
    classList: {
      contains: name => names.has(name),
      toggle: (name, on) => (on ? names.add(name) : names.delete(name)),
      remove: name => names.delete(name),
    },
  });
};

test('a workspace further down the list comes in from below, one further up from above', () => {
  const order = ['a', 'b', 'c'];
  assert.equal(switchDirection(order, 'a', 'c'), FROM.below);
  assert.equal(switchDirection(order, 'c', 'b'), FROM.above);
});

test('there is no direction from or to a workspace the list doesn\'t have, nor to the one already in front', () => {
  const order = ['a', 'b'];
  assert.equal(switchDirection(order, '', 'a'), '');
  assert.equal(switchDirection(order, 'closed', 'a'), '');
  assert.equal(switchDirection(order, 'a', 'team'), '');
  assert.equal(switchDirection(order, 'b', 'b'), '');
});

test('the workspace left stays in sight, leaving, while the new one comes in from its side of the list', () => {
  const a = layer('active');
  const b = layer();
  bringToFront([['a', a], ['b', b]], 'b', FROM.below);
  assert.deepEqual([...a.names], ['leaving']);
  assert.deepEqual([...b.names], ['active']);
  assert.equal(a.dataset.from, FROM.below);
  assert.equal(b.dataset.from, FROM.below);
});

test('a second switch before the first one ended hides the layer that was still leaving', () => {
  const a = layer('leaving');
  a.dataset.from = FROM.below;
  const b = layer('active');
  const c = layer();
  bringToFront([['a', a], ['b', b], ['c', c]], 'c', FROM.below);
  assert.deepEqual([...a.names], []);
  assert.equal(a.dataset.from, undefined);
  assert.deepEqual([...b.names], ['leaving']);
  assert.deepEqual([...c.names], ['active']);
});

test('going back to the workspace still leaving brings it in front again', () => {
  const a = layer('leaving');
  const b = layer('active');
  bringToFront([['a', a], ['b', b]], 'a', FROM.above);
  assert.deepEqual([...a.names], ['active']);
  assert.deepEqual([...b.names], ['leaving']);
});

test('with no direction the new workspace shows and nothing is left leaving', () => {
  const a = layer('active');
  a.dataset.from = FROM.above;
  const b = layer();
  bringToFront([['a', a], ['b', b]], 'b', '');
  assert.deepEqual([...a.names], []);
  assert.deepEqual([...b.names], ['active']);
  assert.equal(a.dataset.from, undefined);
  assert.equal(b.dataset.from, undefined);
});

test('a leaving layer is out of sight once its animation ends, and an animation inside a layer changes nothing', () => {
  /** @type {Record<string, (e: any) => void>} */
  const heard = {};
  const container = /** @type {any} */ ({ addEventListener: (name, fn) => { heard[name] = fn; } });
  stopLeaving(container);
  const a = layer('leaving');
  a.parentElement = container;
  const inside = layer('leaving');
  inside.parentElement = a;
  heard.animationend({ target: inside });
  assert.equal(inside.names.has('leaving'), true);
  heard.animationend({ target: a });
  assert.equal(a.names.has('leaving'), false);
  const b = layer('leaving');
  b.parentElement = container;
  heard.animationcancel({ target: b });
  assert.equal(b.names.has('leaving'), false);
});
