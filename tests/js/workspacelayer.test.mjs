// Tests for what's in a workspace out of sight (src/Termilly.Desktop/wwwroot/js/workspacelayer.js).
// Run with: node --test tests/js/workspacelayer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inHiddenWorkspace, bringToFront, stopLeaving } from '../../src/Termilly.Desktop/wwwroot/js/workspacelayer.js';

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

/** A layer as bringToFront needs it: its classes. @param {string[]} classes */
const layer = (...classes) => {
  const names = new Set(classes);
  return /** @type {any} */ ({
    names,
    classList: {
      contains: name => names.has(name),
      toggle: (name, on) => (on ? names.add(name) : names.delete(name)),
      remove: name => names.delete(name),
    },
  });
};

test('the workspace left stays in sight, leaving, while the new one comes in', () => {
  const a = layer('active');
  const b = layer();
  bringToFront([['a', a], ['b', b]], 'b', true);
  assert.deepEqual([...a.names], ['leaving']);
  assert.deepEqual([...b.names], ['active']);
});

test('a second switch before the first one ended hides the layer that was still leaving', () => {
  const a = layer('leaving');
  const b = layer('active');
  const c = layer();
  bringToFront([['a', a], ['b', b], ['c', c]], 'c', true);
  assert.deepEqual([...a.names], []);
  assert.deepEqual([...b.names], ['leaving']);
  assert.deepEqual([...c.names], ['active']);
});

test('going back to the workspace still leaving brings it in front again', () => {
  const a = layer('leaving');
  const b = layer('active');
  bringToFront([['a', a], ['b', b]], 'a', true);
  assert.deepEqual([...a.names], ['active']);
  assert.deepEqual([...b.names], ['leaving']);
});

test('not animated, the new workspace shows and nothing is left leaving', () => {
  const a = layer('active');
  const b = layer();
  bringToFront([['a', a], ['b', b]], 'b', false);
  assert.deepEqual([...a.names], []);
  assert.deepEqual([...b.names], ['active']);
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
