// Tests for drawing the sidebar's lists again by patching (src/Termilly.Desktop/wwwroot/js/patchdom.js): a row that
// stays is the same element afterwards, so the one under the pointer keeps its hover while spinners redraw the list.
// Run with: node --test tests/js/patchdom.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml } from './minidom.mjs';
import { patchChildren } from '../../src/Termilly.Desktop/wwwroot/js/patchdom.js';

/** A node of minidom's made into one that can change, with the DOM methods patchdom.js uses. */
function live(node) {
  const out = {
    nodeType: node.nodeType, nodeName: node.nodeName, nodeValue: node.nodeValue, parent: null, childNodes: [],
    attrs: new Map(Object.entries(node.attrs ?? {})),
    get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); },
    getAttribute(name) { return this.attrs.get(name) ?? null; },
    hasAttribute(name) { return this.attrs.has(name); },
    setAttribute(name, value) { this.attrs.set(name, value); writes.push(`${name}=${value}`); },
    removeAttribute(name) { this.attrs.delete(name); writes.push(`-${name}`); },
    appendChild(child) { take(child); child.parent = this; this.childNodes.push(child); return child; },
    replaceChild(child, old) {
      take(child);
      child.parent = this;
      this.childNodes[this.childNodes.indexOf(old)] = child;
      return old;
    },
    removeChild(child) { this.childNodes.splice(this.childNodes.indexOf(child), 1); return child; },
  };
  for (const child of node.childNodes) out.appendChild(live(child));
  return out;
}

/** @type {string[]} */
let writes = [];
/** Takes a node out of where it was, as the DOM does when it's put somewhere else. */
const take = node => node.parent?.removeChild(node);
const page = html => live({ nodeType: 1, nodeName: '#ROOT', nodeValue: null, childNodes: parseHtml(html) });
/** The markup a node stands for, to compare. */
const markup = node => node.nodeType === 3 ? node.nodeValue
  : `<${node.nodeName}${node.attributes.map(a => ` ${a.name}="${a.value}"`).join('')}>${node.childNodes.map(markup).join('')}`;
const rows = (...spinning) => ['w1', 'w2', 'w3'].map(id =>
  `<div class="ws-row" data-ws="${id}"><span class="ws-name">${id}</span>${spinning.includes(id) ? '<span class="activity spin"></span>' : ''}</div>`).join('');

test('a spinner starting in another workspace leaves the hovered row the same element, untouched', () => {
  const list = page(rows());
  const hovered = list.childNodes[0];
  writes = [];
  patchChildren(list, page(rows('w2')));
  assert.equal(list.childNodes[0], hovered);
  assert.equal(markup(list), markup(page(rows('w2'))));
  assert.deepEqual(writes, []);
});

test('a row whose own spinner comes and goes is kept, its spinner too while it stays', () => {
  const list = page(rows('w1'));
  const row = list.childNodes[0];
  const spinner = row.childNodes[1];
  patchChildren(list, page(rows('w1', 'w3')));
  assert.equal(list.childNodes[0], row);
  assert.equal(row.childNodes[1], spinner);
  patchChildren(list, page(rows('w3')));
  assert.equal(list.childNodes[0], row);
  assert.equal(markup(list), markup(page(rows('w3'))));
});

test('only the attributes that changed are written, and those gone are removed', () => {
  const list = page('<div class="ws-row" data-ws="w1" title="Ctrl+Alt+1"></div>');
  writes = [];
  patchChildren(list, page('<div class="ws-row active" data-ws="w1"></div>'));
  assert.deepEqual(writes, ['-title', 'class=ws-row active']);
});

test('text that changed is set in place', () => {
  const list = page('<span class="ws-count">2</span>');
  const text = list.childNodes[0].childNodes[0];
  patchChildren(list, page('<span class="ws-count">3</span>'));
  assert.equal(list.childNodes[0].childNodes[0], text);
  assert.equal(text.nodeValue, '3');
});

test('a row for another workspace or tag in the same place is a new element', () => {
  const list = page('<div data-ws="w1"></div><span></span>');
  const [first, second] = list.childNodes;
  patchChildren(list, page('<div data-ws="w2"></div><b></b>'));
  assert.notEqual(list.childNodes[0], first);
  assert.notEqual(list.childNodes[1], second);
  assert.equal(markup(list), markup(page('<div data-ws="w2"></div><b></b>')));
});

test('rows added are appended and rows gone are removed', () => {
  const list = page(rows());
  patchChildren(list, page(`${rows()}<div data-ws="w4"></div>`));
  assert.equal(list.childNodes.length, 4);
  patchChildren(list, page('<div class="ws-row" data-ws="w1"></div>'));
  assert.equal(markup(list), markup(page('<div class="ws-row" data-ws="w1"></div>')));
});

test('a box that is typed in is kept only as it was: one standing for something else now is a new box', () => {
  const list = page('<div><input data-team-text="q1" value=""></div>');
  const box = list.childNodes[0].childNodes[0];
  patchChildren(list, page('<div><input data-team-text="q1" value=""></div>'));
  assert.equal(list.childNodes[0].childNodes[0], box, 'the same box stays');
  patchChildren(list, page('<div><input data-team-text="q2" value=""></div>'));
  assert.notEqual(list.childNodes[0].childNodes[0], box, 'what was typed for q1 does not go to q2');
});

test('a Chat whose reply grows keeps its earlier lines as they were: only the growing reply\'s text is written', () => {
  const chat = reply => `<div class="cv-lines"><div class="cv-prompt">fix it</div><div class="cv-tool">Read a.cs</div><div class="cv-reply">${reply}</div></div>`;
  const feed = page(chat('Looking'));
  const [prompt, tool, growing] = feed.childNodes[0].childNodes;
  writes = [];
  patchChildren(feed, page(chat('Looking at a.cs')));
  assert.deepEqual(feed.childNodes[0].childNodes, [prompt, tool, growing]);
  assert.equal(growing.childNodes[0].nodeValue, 'Looking at a.cs');
  assert.deepEqual(writes, []);
});

test('a Chat card for another question is a new card: the answer box typed in for the last one isn\'t kept', () => {
  const card = menu => `<div class="cv-card" data-menu="${menu}"><div class="cv-question">Pick</div><input class="cv-answer"></div>`;
  const feed = page(card('q1'));
  const old = feed.childNodes[0];
  patchChildren(feed, page(card('q2')));
  assert.notEqual(feed.childNodes[0], old);
});
