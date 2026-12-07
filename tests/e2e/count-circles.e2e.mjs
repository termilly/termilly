// @ts-check
// Covers: js/countcircles.js css/teams.css (.tm-need, .tm-done, .tm-error)
// The numbers in the yellow Needs you, green Done and red Errors circles sit in the middle, measured in the pixels the engine
// draws: single and double digits, dark and light themes, two fonts, and both ways of reading the cap height (the
// cap unit, and the canvas older WebKitGTK falls back on), up and down and across.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { readPng } from './png.mjs';

const COUNTS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '12', '40', '99'];
const KINDS = ['needs', 'done', 'errors'];
/** The board's backdrop: a colour nothing else on screen has, to find the board in the screenshot. */
const BOARD = [255, 0, 255];
const BOARD_CSS = 'rgb(255, 0, 255)';
const BOARD_ID = 'count-circle-board';
/** Rows this near the circle's top and bottom are its rounded edge, never ink; columns this near its sides likewise. */
const EDGE_PX = 2;
const SIDE_PX = 3;
/** Where the ink colour is looked for: inside the circle by this much on every side. */
const INK_INSET_PX = 4;
/** A pixel at least half way from the fill to the ink is ink. */
const HALF = 0.5;
/** A screenshot can't put ink between pixels: up and down the middle is within half a device pixel. Across, text is
 * placed between pixels and only antialiasing tells where, read to about a quarter pixel either way. */
const MISS_UP_DOWN = 0.5;
const MISS_ACROSS = 0.75;
const FONTS = [null, 'DejaVu Sans'];
const THEMES = ['dark', 'light'];
/** How the cap height is read: by the cap unit, or with the cap unit switched off, by the canvas fallback. */
const CAP_PATHS = ['engine', 'canvas'];
/** The CSS unit the canvas path stands in for. */
const CAP = 'cap';

/** Puts every count, in every kind, on a board in the window's corner; returns the circles' and the board's boxes. */
const showBoard = (app, theme, font, capPath) => app.eval(async (t, id, counts, kinds, boardCss, themeName, fontName, path, capWord) => {
  const { applyCountCentre, countCircleHtml, COUNT_KIND } = await t.import('countcircles.js');
  const document = globalThis.document, frame = globalThis.requestAnimationFrame;
  document.getElementById(id)?.remove();
  document.documentElement.dataset.theme = themeName;
  // The measurement reads the page font, so the page takes the board's.
  document.body.style.fontFamily = fontName ? `"${fontName}"` : '';
  if (fontName) await document.fonts.load(`700 10px "${fontName}"`);
  const board = document.createElement('div');
  board.id = id;
  board.style.cssText = `position:fixed;left:24px;top:24px;z-index:2147483647;padding:6px;background:${boardCss};display:grid;gap:6px`;
  board.innerHTML = kinds.map(k => `<div style="display:flex;gap:6px">${counts.map(n => countCircleHtml(COUNT_KIND[k], n)).join('')}</div>`).join('');
  document.body.append(board);
  // Without the cap unit: the engine is made to say it has none, and the page's own entry point picks the fallback.
  // A canvas measuring a capital is the fallback at work: counted, to tell which way the cap height was read.
  const css = globalThis.CSS, supports = css.supports, engineHasCap = supports.call(css, 'height', '1' + capWord);
  const canvasText = globalThis.CanvasRenderingContext2D.prototype, measureText = canvasText.measureText;
  let capitals = 0;
  canvasText.measureText = function (text) { if (/^[A-Z]$/.test(text)) capitals++; return measureText.call(this, text); };
  if (path === 'canvas') css.supports = (...args) => (args.join(' ').includes(capWord) ? false : supports.apply(css, args));
  try {
    if (path === 'canvas' && css.supports('height', '1' + capWord)) throw new Error('The cap unit could not be turned off');
    applyCountCentre(document);
  } finally { css.supports = supports; canvasText.measureText = measureText; }
  await new Promise(r => frame(() => frame(r)));
  const box = e => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height }; };
  return {
    ratio: globalThis.devicePixelRatio, board: box(board), measured: document.documentElement.dataset.countCentre ?? null,
    readByCanvas: capitals > 0, engineHasCap,
    circles: [...board.querySelectorAll('span')].map(e => ({ kind: e.className, count: e.textContent, ...box(e) })),
  };
}, BOARD_ID, COUNTS, KINDS, BOARD_CSS, theme, font, capPath, CAP);

const isBoard = c => c[0] === BOARD[0] && c[1] === BOARD[1] && c[2] === BOARD[2];

/** The board's top-left corner in the screenshot. @param {import('./png.mjs').Picture} picture */
function findBoard(picture) {
  for (let y = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++) if (isBoard(picture.rgb(x, y))) return { x, y };
  throw new Error('The board is not in the screenshot');
}

/**
 * How far along a line of samples the ink's middle sits from the line's middle: the first and last samples at least
 * half ink, widened by the share of ink in the samples just outside them.
 * @param {number[]} line
 */
function middleOffset(line) {
  const first = line.findIndex(v => v > HALF), last = line.findLastIndex(v => v > HALF);
  if (first < 0) return null;
  const start = first - (line[first - 1] ?? 0), end = last + 1 + (line[last + 1] ?? 0);
  return (start + end) / 2 - line.length / 2;
}

/** How far the ink's middle is from the circle's middle, in device px, across (x) and up and down (y). */
function inkOffset(picture, circle, origin, ratio) {
  const x0 = origin.x + Math.round(circle.left * ratio), x1 = origin.x + Math.round((circle.left + circle.width) * ratio);
  const y0 = origin.y + Math.round(circle.top * ratio), y1 = origin.y + Math.round((circle.top + circle.height) * ratio);
  const fill = picture.rgb(x0 + Math.round(SIDE_PX / 2 * ratio), Math.round((y0 + y1) / 2));
  const distance = c => Math.hypot(c[0] - fill[0], c[1] - fill[1], c[2] - fill[2]);
  // The ink's colour: the pixel inside the circle farthest from the fill. A pixel's ink: how far it goes towards it.
  let ink = fill;
  for (let y = y0 + INK_INSET_PX * ratio; y < y1 - INK_INSET_PX * ratio; y++) for (let x = x0 + SIDE_PX * ratio; x < x1 - SIDE_PX * ratio; x++) {
    const c = picture.rgb(Math.round(x), Math.round(y));
    if (distance(c) > distance(ink)) ink = c;
  }
  const toInk = [ink[0] - fill[0], ink[1] - fill[1], ink[2] - fill[2]], reach = toInk[0] ** 2 + toInk[1] ** 2 + toInk[2] ** 2 || 1;
  const inkAt = (x, y) => { const c = picture.rgb(x, y); return Math.max(0, Math.min(1, ((c[0] - fill[0]) * toInk[0] + (c[1] - fill[1]) * toInk[1] + (c[2] - fill[2]) * toInk[2]) / reach)); };
  const most = (from, to, at) => { let m = 0; for (let i = Math.round(from); i < Math.round(to); i++) m = Math.max(m, at(i)); return m; };
  const rows = [], cols = [];
  for (let y = y0; y < y1; y++) rows.push(y < y0 + EDGE_PX * ratio || y >= y1 - EDGE_PX * ratio ? 0 : most(x0 + SIDE_PX * ratio, x1 - SIDE_PX * ratio, x => inkAt(x, y)));
  for (let x = x0; x < x1; x++) cols.push(x < x0 + EDGE_PX * ratio || x >= x1 - EDGE_PX * ratio ? 0 : most(y0 + INK_INSET_PX * ratio, y1 - INK_INSET_PX * ratio, y => inkAt(x, y)));
  const x = middleOffset(cols), y = middleOffset(rows);
  if (x === null || y === null) throw new Error(`No ink in the ${circle.kind} circle with ${circle.count}`);
  return { x, y };
}

test('the numbers sit in the middle of the Needs you, Done and Errors circles, with and without the cap unit', async () => {
  const repo = await makeRepo();
  let app, failed = true;
  try {
    app = await startApp({ folder: repo.folder, name: 'count-circles' });
    await app.waitFor('.xterm');
    const misses = [];
    for (const capPath of CAP_PATHS) for (const font of FONTS) for (const theme of THEMES) {
      const shown = await showBoard(app, theme, font, capPath);
      const where = `${capPath} cap, ${theme}, ${font ?? 'default font'}`;
      assert.equal(shown.measured, 'measured', `${where}: the circles take the worked-out line height`);
      // Without the cap unit the canvas reads the cap height; with it, the canvas isn't asked.
      assert.equal(shown.readByCanvas, capPath === 'canvas' || !shown.engineHasCap, `${where}: the cap height is read the right way`);
      const file = await app.screenshot(`count-circles-${capPath}-${theme}-${font ?? 'default'}`.replace(/\s+/g, '-'));
      assert.ok(file, 'a screenshot is taken');
      const picture = await readPng(file);
      const corner = findBoard(picture);
      const origin = { x: corner.x - Math.round(shown.board.left * shown.ratio), y: corner.y - Math.round(shown.board.top * shown.ratio) };
      for (const circle of shown.circles) {
        const off = inkOffset(picture, circle, origin, shown.ratio);
        if (Math.abs(off.y) > MISS_UP_DOWN) misses.push(`${where}, ${circle.kind} ${circle.count}: ${off.y} device px up/down`);
        if (Math.abs(off.x) > MISS_ACROSS) misses.push(`${where}, ${circle.kind} ${circle.count}: ${off.x} device px across`);
      }
    }
    assert.deepEqual(misses, []);
    failed = false;
  } finally { await app?.stop({ failed }); await repo.dispose(); }
});
