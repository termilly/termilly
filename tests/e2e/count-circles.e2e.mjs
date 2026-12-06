// @ts-check
// Covers: js/countcircles.js css/teams.css (.tm-need, .tm-done)
// The numbers in the yellow Needs you and green Done circles sit in the middle, measured in the pixels the engine
// draws: single and double digits, dark and light themes, two fonts. A screenshot can't put ink between pixels, so
// "in the middle" is within half a device pixel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { readPng } from './png.mjs';

const COUNTS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '12', '40', '99'];
const KINDS = ['tm-need', 'tm-done'];
/** The board's backdrop: a colour nothing else on screen has, to find the board in the screenshot. */
const BOARD = [255, 0, 255];
const BOARD_CSS = 'rgb(255, 0, 255)';
const BOARD_ID = 'count-circle-board';
/** Rows this near the circle's top and bottom are its rounded edge, never ink. */
const EDGE_PX = 2;
/** Columns this near its sides likewise. */
const SIDE_PX = 3;
/** How far from the fill a pixel must be to count fully as ink (RGB distance). */
const INK_DISTANCE = 200;
const HALF = 0.5;
const FONTS = [null, 'DejaVu Sans'];
const THEMES = ['dark', 'light'];

/** Puts every count, in both kinds, on a board in the window's corner; returns the circles' and the board's boxes. */
const showBoard = (app, theme, font) => app.eval(async (t, ids, counts, kinds, boardCss, themeName, fontName) => {
  const { applyCountCentre } = await t.import('countcircles.js');
  const document = globalThis.document, frame = globalThis.requestAnimationFrame;
  document.getElementById(ids)?.remove();
  document.documentElement.dataset.theme = themeName;
  const board = document.createElement('div');
  board.id = ids;
  board.style.cssText = `position:fixed;left:24px;top:24px;z-index:2147483647;padding:6px;background:${boardCss};display:grid;gap:6px;${fontName ? `font-family:"${fontName}"` : ''}`;
  board.innerHTML = kinds.map(k => `<div style="display:flex;gap:6px">${counts.map(n => `<span class="${k}">${n}</span>`).join('')}</div>`).join('');
  document.body.append(board);
  if (fontName) await document.fonts.load(`700 10px "${fontName}"`);
  applyCountCentre(document);
  // The measurement reads the page font; the board's own font is measured by giving the page the same one.
  if (fontName) { document.body.style.fontFamily = `"${fontName}"`; applyCountCentre(document); }
  await new Promise(r => frame(() => frame(r)));
  const box = e => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height }; };
  return {
    ratio: globalThis.devicePixelRatio, board: box(board), measured: document.documentElement.dataset.countCentre ?? null,
    circles: [...board.querySelectorAll('span')].map(e => ({ kind: e.className, count: e.textContent, ...box(e) })),
  };
}, BOARD_ID, COUNTS, KINDS, BOARD_CSS, theme, font);

const isBoard = c => c[0] === BOARD[0] && c[1] === BOARD[1] && c[2] === BOARD[2];

/** The board's top-left corner in the screenshot. @param {import('./png.mjs').Picture} picture */
function findBoard(picture) {
  for (let y = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++) if (isBoard(picture.rgb(x, y))) return { x, y };
  throw new Error('The board is not in the screenshot');
}

/** How far the ink's middle is below the circle's middle, in device px. */
function inkOffset(picture, circle, origin, ratio) {
  const x0 = origin.x + Math.round(circle.left * ratio), x1 = origin.x + Math.round((circle.left + circle.width) * ratio);
  const y0 = origin.y + Math.round(circle.top * ratio), y1 = origin.y + Math.round((circle.top + circle.height) * ratio);
  const fill = picture.rgb(x0 + Math.round(SIDE_PX / 2 * ratio), Math.round((y0 + y1) / 2));
  const ink = (x, y) => { const c = picture.rgb(x, y); return Math.min(1, Math.hypot(c[0] - fill[0], c[1] - fill[1], c[2] - fill[2]) / INK_DISTANCE); };
  const rows = [];
  for (let y = y0; y < y1; y++) {
    let most = 0;
    if (y >= y0 + EDGE_PX * ratio && y < y1 - EDGE_PX * ratio) for (let x = x0 + Math.round(SIDE_PX * ratio); x < x1 - Math.round(SIDE_PX * ratio); x++) most = Math.max(most, ink(x, y));
    rows.push(most);
  }
  const first = rows.findIndex(v => v > HALF), last = rows.findLastIndex(v => v > HALF);
  if (first < 0) throw new Error(`No ink in the ${circle.kind} circle with ${circle.count}`);
  // Antialiased rows beyond the solid ones count for the share of ink they hold.
  const top = first - (rows[first - 1] ?? 0), bottom = last + 1 + (rows[last + 1] ?? 0);
  return (top + bottom) / 2 - (y1 - y0) / 2;
}

test('the numbers sit in the middle of the Needs you and Done circles', async () => {
  const repo = await makeRepo();
  let app, failed = true;
  try {
    app = await startApp({ folder: repo.folder, name: 'count-circles' });
    await app.waitFor('.xterm');
    const misses = [];
    for (const font of FONTS) for (const theme of THEMES) {
      const shown = await showBoard(app, theme, font);
      assert.equal(shown.measured, 'measured', 'the circles take the worked-out line height');
      const file = await app.screenshot(`count-circles-${theme}-${font ?? 'default'}`.replace(/\s+/g, '-'));
      assert.ok(file, 'a screenshot is taken');
      const picture = await readPng(file);
      const corner = findBoard(picture);
      const origin = { x: corner.x - Math.round(shown.board.left * shown.ratio), y: corner.y - Math.round(shown.board.top * shown.ratio) };
      for (const circle of shown.circles) {
        const offset = inkOffset(picture, circle, origin, shown.ratio);
        if (Math.abs(offset) > HALF) misses.push(`${theme} ${font ?? 'default font'} ${circle.kind} ${circle.count}: ${offset} device px`);
      }
    }
    assert.deepEqual(misses, []);
    failed = false;
  } finally { await app?.stop({ failed }); await repo.dispose(); }
});
