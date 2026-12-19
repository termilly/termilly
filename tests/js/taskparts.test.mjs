// Tests for the task viewer's parts (src/Termilly.Desktop/wwwroot/js/taskparts.js): a part splits in halves, right or
// down, halves split again, and closing one gives its place to the other half.
// Run with: node --test tests/js/taskparts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** Just enough of an element: children, a parent, a style, a dataset, listeners that do nothing. */
function fakeElement() {
  const el = {
    className: '', style: { flex: '' }, dataset: {}, parent: null, children: [],
    append(...kids) { for (const kid of kids) { kid.parent?.children.splice(kid.parent.children.indexOf(kid), 1); kid.parent = el; el.children.push(kid); } },
    remove() { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null; },
    replaceWith(other) {
      const at = el.parent.children.indexOf(el);
      other.parent?.children.splice(other.parent.children.indexOf(other), 1);
      el.parent.children[at] = other;
      other.parent = el.parent;
      el.parent = null;
    },
    addEventListener() {},
  };
  return el;
}
globalThis.document = { createElement: () => fakeElement(), documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.addEventListener = () => {};

const { newPart, partsOf, splitPart, removePart, SPLIT } = await import('../../src/Termilly.Desktop/wwwroot/js/taskparts.js');

/** A viewer holding one part, as js/taskviewer.js makes it. */
function viewer() {
  const host = fakeElement();
  const part = newPart();
  part.key = 'a';
  host.append(part.el);
  return { host, part };
}

test('a part split right has a new half after it, even, the split in its place', () => {
  const { host, part } = viewer();
  const { added, root } = splitPart(part, part, SPLIT.right);
  added.key = 'b';
  assert.deepEqual(partsOf(root).map(p => p.key), ['a', 'b']);
  assert.equal(host.children[0], root.el);
  assert.equal(root.el.dataset.dir, SPLIT.right);
  assert.deepEqual(root.el.children.map(c => c.className), ['task-part', 'task-split-handle', 'task-part']);
  assert.equal(part.el.style.flex, '0.5 1 0');
  assert.equal(added.el.style.flex, '0.5 1 0');
});

test('a half splits again, down, in its place', () => {
  const { part } = viewer();
  const first = splitPart(part, part, SPLIT.right);
  const b = first.added;
  let root = first.root;
  b.key = 'b';
  const next = splitPart(root, b, SPLIT.down);
  next.added.key = 'c';
  root = next.root;
  assert.deepEqual(partsOf(root).map(p => p.key), ['a', 'b', 'c']);
  assert.equal(root.second.dir, SPLIT.down);
  assert.equal(root.el.children[2], root.second.el);
});

test('closing a half gives its place to the other one; the last one closed leaves nothing', () => {
  const { host, part } = viewer();
  const { added, root } = splitPart(part, part, SPLIT.down);
  added.key = 'b';
  const left = removePart(root, part);
  assert.equal(left, added);
  assert.equal(added.parent, null);
  assert.equal(host.children[0], added.el);
  assert.equal(removePart(left, added), null);
  assert.equal(host.children.length, 0);
});

test('closing a half deep inside keeps the rest where they were', () => {
  const { part } = viewer();
  const first = splitPart(part, part, SPLIT.right);
  const b = first.added;
  let root = first.root;
  b.key = 'b';
  const { added: c } = splitPart(root, b, SPLIT.down);
  c.key = 'c';
  root = removePart(root, b);
  assert.deepEqual(partsOf(root).map(p => p.key), ['a', 'c']);
  assert.equal(c.parent, root);
  assert.equal(root.second, c);
  assert.equal(c.el.style.flex, '0.5 1 0');
});
