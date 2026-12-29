// The worktree's mark on a terminal's icon (css/tags.css): the icon is cut out around it in the mark's own shape, one
// pixel larger on every side, not as a square quarter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const root = new URL('../../src/Termilly.Desktop/wwwroot/', import.meta.url);
const { GIT_ICONS } = await import(new URL('js/giticons.js', root).href);
const css = readFileSync(new URL('css/tags.css', root), 'utf8');

/** The pixels of a path of boxes, each "x,y". @param {string} path */
function pixelsOf(path) {
  const pixels = new Set();
  for (const [, x, y, w, h] of path.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g)) {
    for (let i = 0; i < Number(w); i++) for (let j = 0; j < Number(h); j++) pixels.add(`${Number(x) + i},${Number(y) + j}`);
  }
  return pixels;
}
const pathIn = (/** @type {string} */ text) => /** @type {RegExpExecArray} */ (/ d=["']([^"']+)["']/.exec(text))[1];

test('the icon is cut out in the shape of the mark, a pixel larger on every side', () => {
  const around = new Set();
  // The cut starts a pixel left of and over the mark, so the mark's 0,0 is its 1,1.
  for (const pixel of pixelsOf(pathIn(GIT_ICONS.worktreeCorner))) {
    const [x, y] = pixel.split(',').map(Number);
    for (const i of [0, 1, 2]) for (const j of [0, 1, 2]) around.add(`${x + i},${y + j}`);
  }
  const cut = /** @type {RegExpExecArray} */ (/--cut: url\("([^"]+)"\)/.exec(css))[1];
  assert.deepEqual([...pixelsOf(pathIn(cut))].sort(), [...around].sort());
});

test('no square quarter of the icon is clipped away', () => {
  assert.doesNotMatch(css, /wt-corner\)[^{]*\{[^}]*clip-path/);
});
