// @ts-check
// Icons made of whole pixels only, drawn for 16px: nothing lands between two pixels, so nothing blurs at 100%.
// Slanted lines are steps of single pixels. The title bars' icons (ui.js ICONS, windows.js) are drawn with these.

/** Marks a whole-pixel icon: css/panes.css keeps it at the 16px it was drawn for. */
export const PIXEL_ICON_CLASS = 'px-icon';
const VIEW_BOX = '0 0 16 16';

/** Whole-pixel boxes, written "x y w h, x y w h", as one path. */
const boxes = (/** @type {string} */ list) => list.split(',').map(box => {
  const [x, y, w, h] = box.trim().split(/\s+/).map(Number);
  return `M${x} ${y}h${w}v${h}h${-w}z`;
}).join('');

/** A slanted line: `count` single pixels from x,y, each one step (dx, dy) on. */
export const stair = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ count, /** @type {number} */ dx, /** @type {number} */ dy) =>
  Array.from({ length: count }, (_, i) => `${x + i * dx} ${y + i * dy} 1 1`).join(',');

/** The icon of these box lists, one path each (so two icons can share their first part, a frame). */
export const pixelIcon = (/** @type {string[]} */ ...lists) =>
  `<svg viewBox="${VIEW_BOX}" class="${PIXEL_ICON_CLASS}">${lists.map(list => `<path d="${boxes(list)}" fill="currentColor" stroke="none"/>`).join('')}</svg>`;
