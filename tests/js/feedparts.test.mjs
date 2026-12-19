// Tests for drawing a Chat feed line by line (src/Termilly.Desktop/wwwroot/js/feedparts.js): lines that stay the same
// aren't touched, also when the oldest one leaves a full feed.
// Run with: node --test tests/js/feedparts.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { page, markup, writes, moves } from './livedom.mjs';
import { patchParts } from '../../src/Termilly.Desktop/wwwroot/js/feedparts.js';

const part = (key, text = key) => ({ key, html: `<div class="cv-reply">${text}</div>` });
const parts = (...keys) => keys.map(key => part(key));
const html = list => list.map(p => p.html).join('');

/** A box drawn with these parts, and how it's drawn again. */
function drawn(first) {
  const box = page('');
  let was = patchParts(box, [], first);
  return { box, draw(next) {
    writes.length = 0;
    moves.length = 0;
    was = patchParts(box, was, next);
    assert.equal(markup(box), markup(page(html(next))));
  } };
}

test('the oldest line leaving as a new one comes touches no other line', () => {
  const { box, draw } = drawn(parts('a', 'b', 'c', 'd'));
  const [, b, c, d] = box.childNodes;
  draw(parts('b', 'c', 'd', 'e'));
  assert.deepEqual(box.childNodes.slice(0, 3).map(n => [b, c, d].indexOf(n)), [0, 1, 2]);
  assert.deepEqual(writes, []);
});

test('a line that changed is patched in its place, as the same element', () => {
  const { box, draw } = drawn(parts('a', 'b', 'c'));
  const b = box.childNodes[1];
  draw([part('a'), part('b', 'grown'), part('c')]);
  assert.equal(box.childNodes[1], b);
});

test('a line that gets a second element keeps it before the next line, and loses it again', () => {
  const { draw } = drawn(parts('a', 'b'));
  draw([{ key: 'a', html: '<div>a</div><div>note</div>' }, part('b')]);
  draw(parts('a', 'b'));
});

test('a line whose element becomes another kind is replaced there', () => {
  const { draw } = drawn(parts('a', 'b'));
  draw([{ key: 'a', html: '<p>a</p>' }, part('b')]);
});

test('lines shown again between others, hidden, and in another order', () => {
  const { draw } = drawn(parts('a', 'd'));
  draw(parts('a', 'b', 'c', 'd'));
  draw(parts('d', 'c', 'a'));
  draw([]);
  draw(parts('x'));
});

test('two lines with one key both show, and both go', () => {
  const { draw } = drawn([part('a', '1'), part('a', '2'), part('b')]);
  draw([part('a', '1'), part('a', '2'), part('b'), part('c')]);
  draw(parts('b'));
});
