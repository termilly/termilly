// @ts-check
// The branch icon (research/mockups/worktree-branch-icons, C): three rings, a trunk and a branch whose bends are cut.
// Drawn in screen pixels at the window's scale, not on a 16px grid stretched to it: at 125% or 150% a pixel of a 16px
// drawing covers one and a half screen pixels and blurs. Every edge is a whole screen pixel and every line one width;
// crisp edges keep that when the icon itself sits between two pixels.

import { PIXEL_ICON_CLASS, SMALL_PIXEL_ICON_CLASS } from './pixelicon.js';

/** What sits in the icon's bottom right corner, on the + menu's two worktree buttons. */
export const BRANCH_MARK = Object.freeze({ none: 'none', check: 'check', list: 'list' });

/**
 * A drawing on its grid. A point names a pixel, so [3, 3] is the 4th across and down.
 * @typedef {[number, number]} Point
 * @typedef {{ line: Point[] } | { ring: Point }} Shape
 * @typedef {{ grid: number, shapes: Shape[], marks: Record<string, Shape[]>, cls: string, shift?: number }} Drawing
 */

/** A ring's size on the grid: a 3 pixel box with a 1 pixel hole at 100%. */
const RING = 3;

/** The 16px icon: menus and the + menu's buttons, with room in the corner for a mark. */
const MENU = Object.freeze(/** @type {Drawing} */ ({
  grid: 16,
  shapes: [
    { line: [[2, 2], [2, 11]] },
    { line: [[9, 2], [9, 5], [8, 6], [4, 6], [2, 8]] },
    { ring: [2, 2] }, { ring: [9, 2] }, { ring: [2, 11] },
  ],
  marks: {
    [BRANCH_MARK.none]: [],
    [BRANCH_MARK.check]: [{ line: [[9, 11], [11, 13], [14, 10]] }],
    [BRANCH_MARK.list]: [9, 11, 13].map(y => ({ line: [[9, y], [13, y]] })),
  },
  cls: PIXEL_ICON_CLASS,
}));

/** Where the terminal menu draws the branch: it has no corner mark there, so it sits nearer the middle of its box. */
const TERMINAL_MENU_SHIFT = 2;

/**
 * A drawing moved right and down by CSS pixels, without its corner marks. It moves in whole screen pixels after it's
 * drawn, so its shape stays the one it has where it isn't moved.
 * @param {Drawing} drawing @param {number} by
 */
const shifted = (drawing, by) => Object.freeze(/** @type {Drawing} */ ({ ...drawing, marks: { [BRANCH_MARK.none]: [] }, shift: by }));

/** The 12px mark on the sidebar's workspace and terminal rows. */
const MARK = Object.freeze(/** @type {Drawing} */ ({
  grid: 12,
  shapes: [
    { line: [[2, 1], [2, 9]] },
    { line: [[9, 1], [9, 4], [8, 5], [4, 5], [2, 7]] },
    { ring: [2, 1] }, { ring: [9, 1] }, { ring: [2, 9] },
  ],
  marks: { [BRANCH_MARK.none]: [] },
  cls: SMALL_PIXEL_ICON_CLASS,
}));

/** The sizes the icon comes in. */
export const BRANCH_ICON = Object.freeze({ menu: MENU, terminalMenu: shifted(MENU, TERMINAL_MENU_SHIFT), mark: MARK });

/** The window's scale: screen pixels to a CSS pixel. */
export const screenScale = () => globalThis.devicePixelRatio || 1;

/** The scale of the window an element is in (a detached window may be on another screen), the main one's without it. */
export const scaleOf = (/** @type {Element | undefined} */ el) => el?.ownerDocument.defaultView?.devicePixelRatio || screenScale();

/** How far below a whole scale a line still rounds up to it: 175% draws two pixel lines. */
const LINE_ROUNDS_UP = 0.25;

/** A line's width in screen pixels: one up to 175%, then two. */
const lineWidthAt = (/** @type {number} */ scale) => Math.max(1, Math.floor(scale + LINE_ROUNDS_UP));

/** The screen pixels lit, a square of them that shapes are drawn into and cut out of. */
class Pixels {
  /** @param {number} n */
  constructor(n) { this.n = n; this.on = new Uint8Array(n * n); }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {boolean} lit */
  set(x, y, w, h, lit) {
    for (let row = Math.max(0, y); row < Math.min(this.n, y + h); row++) {
      for (let col = Math.max(0, x); col < Math.min(this.n, x + w); col++) this.on[row * this.n + col] = lit ? 1 : 0;
    }
  }

  /** The first and last lit column and row: [x0, x1, y0, y1]. */
  bounds() {
    let x0 = this.n, x1 = -1, y0 = this.n, y1 = -1;
    for (let i = 0; i < this.on.length; i++) {
      if (!this.on[i]) continue;
      const x = i % this.n, y = Math.floor(i / this.n);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return [x0, x1, y0, y1];
  }

  /** Each row's runs of lit pixels, as one path of boxes. */
  path() {
    let d = '';
    for (let y = 0; y < this.n; y++) {
      for (let x = 0; x < this.n; x++) {
        if (!this.on[y * this.n + x]) continue;
        const start = x;
        while (x < this.n && this.on[y * this.n + x]) x++;
        d += `M${start} ${y}h${x - start}v1h${start - x}z`;
      }
    }
    return d;
  }
}

/**
 * A line's points in screen pixels. Rounding each point alone would tilt a 45° run at 125%, so a slanted run keeps
 * its distance across and goes as far down as across; a straight run keeps its other axis.
 * @param {Point[]} grid @param {(v: number) => number} at
 * @returns {Point[]}
 */
function screenPoints(grid, at) {
  /** @type {Point[]} */
  const out = [[at(grid[0][0]), at(grid[0][1])]];
  for (let i = 1; i < grid.length; i++) {
    const [px, py] = out[i - 1], [gx, gy] = grid[i], [ox, oy] = grid[i - 1];
    if (gx !== ox && gy !== oy) out.push([at(gx), py + Math.sign(gy - oy) * Math.abs(at(gx) - px)]);
    else out.push(gx === ox ? [px, at(gy)] : [at(gx), py]);
  }
  return out;
}

/** Draws a line from one screen pixel to another, straight or at 45°, in squares of the line's width. */
function drawRun(/** @type {Pixels} */ px, /** @type {Point} */ [x0, y0], /** @type {Point} */ [x1, y1], /** @type {number} */ w) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
  for (let i = 0; i <= steps; i++) px.set(Math.round(x0 + (x1 - x0) * i / steps), Math.round(y0 + (y1 - y0) * i / steps), w, w, true);
}

/**
 * A drawing's lit screen pixels where its grid puts them, in a box `room` pixels bigger on each side. Lines go from
 * the rings' middles and the rings go on top, cutting their holes, so a line meets a ring's edge at every scale.
 * @param {Drawing} drawing @param {string} mark @param {number} scale @param {number} room
 */
function drawAt(drawing, mark, scale, room) {
  const n = Math.round(drawing.grid * scale) + 2 * room, w = lineWidthAt(scale);
  const at = (/** @type {number} */ v) => Math.round(v * scale) + room;
  const px = new Pixels(n);
  const shapes = [...drawing.shapes, ...(drawing.marks[mark] ?? [])];
  for (const shape of shapes) {
    if (!('line' in shape)) continue;
    const points = screenPoints(shape.line, at);
    for (let i = 1; i < points.length; i++) drawRun(px, points[i - 1], points[i], w);
  }
  for (const shape of shapes) {
    if (!('ring' in shape)) continue;
    const reach = Math.max(1, Math.round((RING * scale - w) / 2));
    const size = w + 2 * reach, x = at(shape.ring[0]) - reach, y = at(shape.ring[1]) - reach;
    px.set(x, y, size, size, true);
    px.set(x + w, y + w, size - 2 * w, size - 2 * w, false);
  }
  return px;
}

/** How far to move a run of lit pixels from `low` to `high` so it sits inside 0 to n, the least it takes. */
const shiftInto = (/** @type {number} */ low, /** @type {number} */ high, /** @type {number} */ n) =>
  (high >= n ? n - 1 - high : 0) + (low < 0 ? -low : 0);

/** The bounds [x0, x1, y0, y1] that take in both of two. @param {number[]} a @param {number[]} b */
const spanning = ([ax0, ax1, ay0, ay1], [bx0, bx1, by0, by1]) => [Math.min(ax0, bx0), Math.max(ax1, bx1), Math.min(ay0, by0), Math.max(ay1, by1)];

/**
 * The lit screen pixels of a drawing at a scale, in its box. Rounding at some scales (12px at 175%) pushes a ring past
 * the edge: then the whole drawing moves back in, by the same amount with every mark, so a mark never moves the branch.
 * @param {Drawing} drawing @param {string} mark @param {number} scale
 * @param {number} [room] screen pixels of box to add on each side (tests: what would be cut off)
 */
export function branchPixels(drawing, mark, scale, room = 0) {
  const n = Math.round(drawing.grid * scale) + 2 * room, spare = n;
  const [x0, x1, y0, y1] = Object.keys(drawing.marks).map(m => drawAt(drawing, m, scale, room + spare).bounds())
    .reduce(spanning);
  const by = Math.round((drawing.shift ?? 0) * scale);
  const dx = by + shiftInto(x0 - spare + by, x1 - spare + by, n), dy = by + shiftInto(y0 - spare + by, y1 - spare + by, n);
  const wide = drawAt(drawing, mark, scale, room + spare), px = new Pixels(n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px.on[y * n + x] = wide.on[(y + spare - dy) * wide.n + x + spare - dx];
  return px;
}

/**
 * The icon as an SVG whose box is the drawing's size in screen pixels at this scale.
 * @param {Drawing} drawing one of BRANCH_ICON
 * @param {string} [mark] one of BRANCH_MARK
 * @param {number} [scale] the window's, by default
 */
export function branchIcon(drawing, mark = BRANCH_MARK.none, scale = screenScale()) {
  const px = branchPixels(drawing, mark, scale);
  return `<svg viewBox="0 0 ${px.n} ${px.n}" class="${drawing.cls}" shape-rendering="crispEdges"><path d="${px.path()}" fill="currentColor" stroke="none"/></svg>`;
}
