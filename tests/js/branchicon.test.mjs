// Tests for the branch icon drawn in screen pixels (branchicon.js): crisp at every display scale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRANCH_ICON, BRANCH_MARK, branchIcon, branchPixels } from '../../src/Termilly.Desktop/wwwroot/js/branchicon.js';

const SCALES = [1, 1.25, 1.5, 1.75, 2];
const lit = (px, x, y) => px.on[y * px.n + x] === 1;

/** The widths of the runs of lit pixels along one row. */
function runsIn(px, y) {
  const runs = [];
  for (let x = 0; x < px.n; x++) {
    if (!lit(px, x, y)) continue;
    const start = x;
    while (x < px.n && lit(px, x, y)) x++;
    runs.push(x - start);
  }
  return runs;
}

test('its box is a whole number of screen pixels, and every edge is on one', () => {
  for (const scale of SCALES) for (const drawing of Object.values(BRANCH_ICON)) {
    const svg = branchIcon(drawing, BRANCH_MARK.none, scale);
    const n = Math.round(drawing.grid * scale);
    assert.ok(svg.startsWith(`<svg viewBox="0 0 ${n} ${n}"`), `${drawing.grid}px at ${scale}`);
    const numbers = svg.match(/d="([^"]*)"/)[1].match(/-?[\d.]+/g).map(Number);
    assert.ok(numbers.every(Number.isInteger), `${drawing.grid}px at ${scale}`);
  }
});

test('lines are one width at every scale: one screen pixel below 175%, then two', () => {
  for (const scale of SCALES) {
    const px = branchPixels(BRANCH_ICON.menu, BRANCH_MARK.list, scale);
    const column = Math.round(12 * scale); // crosses the list's three lines and nothing else
    const w = scale < 1.75 ? 1 : 2;
    assert.deepEqual(runsIn(transposed(px), column), [w, w, w], `at ${scale}`);
  }
});

/** The pixels turned on their side, so a column reads as a row. */
const transposed = px => ({ n: px.n, on: px.on.map((_, i) => px.on[(i % px.n) * px.n + Math.floor(i / px.n)]) });

test('each ring keeps its hole', () => {
  for (const scale of SCALES) for (const drawing of Object.values(BRANCH_ICON)) {
    const px = branchPixels(drawing, BRANCH_MARK.none, scale);
    for (const shape of drawing.shapes.filter(s => s.ring)) {
      const [x, y] = shape.ring.map(v => Math.round(v * scale));
      assert.equal(lit(px, x, y), false, `${drawing.grid}px at ${scale}`);
    }
  }
});

test('the drawing fits its box whole at every scale, with no ring cut off at an edge', () => {
  for (const scale of SCALES) for (const drawing of Object.values(BRANCH_ICON)) {
    const marks = Object.keys(drawing.marks);
    for (const mark of marks) {
      const px = branchPixels(drawing, mark, scale);
      const wide = branchPixels(drawing, mark, scale, 4);
      const count = p => p.on.reduce((a, b) => a + b, 0);
      assert.equal(count(px), count(wide), `${drawing.grid}px ${mark} at ${scale}`);
    }
  }
});

test('the + menu marks add to the corner, the branch stays as it is', () => {
  for (const scale of SCALES) {
    const plain = branchPixels(BRANCH_ICON.menu, BRANCH_MARK.none, scale);
    for (const mark of [BRANCH_MARK.check, BRANCH_MARK.list]) {
      const marked = branchPixels(BRANCH_ICON.menu, mark, scale);
      assert.ok(plain.on.every((on, i) => !on || marked.on[i]), `${mark} at ${scale}`);
      assert.ok(marked.on.some((on, i) => on && !plain.on[i]), `${mark} at ${scale}`);
    }
  }
});

test('the terminal menu draws the same branch, 2 pixels right and 2 down, in whole screen pixels', () => {
  for (const scale of SCALES) {
    const menu = branchPixels(BRANCH_ICON.menu, BRANCH_MARK.none, scale);
    const moved = branchPixels(BRANCH_ICON.terminalMenu, BRANCH_MARK.none, scale);
    const d = Math.round(2 * scale);
    assert.equal(moved.n, menu.n);
    for (let y = 0; y < menu.n; y++) for (let x = 0; x < menu.n; x++) {
      const was = x - d >= 0 && y - d >= 0 && lit(menu, x - d, y - d);
      assert.equal(lit(moved, x, y), was, `${x},${y} at ${scale}`);
    }
  }
});
