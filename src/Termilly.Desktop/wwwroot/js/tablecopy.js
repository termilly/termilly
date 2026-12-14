// @ts-check
// The buttons under a table in an agent's reply (js/replytables.js): the table to the clipboard as padded text, as
// Markdown, or as a picture of it drawn as the Chat view shows it.
import { tableAt, ALIGN } from './mdtable.js';
import { tableText, tableMarkdown } from './tabletext.js';
import { TABLE_COPY } from './replytables.js';
import { copyOut } from './textmenu.js';
import { systemClipboard } from './sysclipboard.js';
import { showToast, TOAST } from './toasts.js';
import { COPIED } from './ui.js';

const PNG = 'image/png';
const FAILED = 'Couldn’t copy the table';
/** The picture's pixels to each of the page's: sharp when pasted on a screen with scaling, or printed. */
const LEAST_SCALE = 2;
/** The space around the table in the picture, in the page's pixels. */
const MARGIN = 12;
const NO_COLOUR = 'rgba(0, 0, 0, 0)';
const CANVAS_2D = '2d';
/** A 1px line drawn half a pixel in covers whole pixels. */
const HALF_PIXEL = 0.5;

/**
 * A cell as the picture draws it.
 * @typedef {{ text: string, font: string, colour: string, back: string, align: string, padX: number, padY: number }} PictureCell
 */

/**
 * A table's copy button, when it was clicked: the table to the clipboard. Handled first, so a click on it in a
 * chapter's heading doesn't fold the chapter too.
 * @param {Element} target what was clicked
 * @param {string} source who copies, as Clipboard shows it
 * @returns {boolean} whether it was one of the buttons
 */
export function copyTable(target, source) {
  const button = /** @type {HTMLElement | null} */ (target.closest?.(TABLE_COPY.button));
  const tools = /** @type {HTMLElement | null} */ (button?.closest(TABLE_COPY.tools));
  if (!button || !tools) return false;
  const doc = target.ownerDocument;
  const table = tableAt((tools.dataset.table ?? '').split('\n'), 0);
  const how = button.dataset.copy;
  if (how === TABLE_COPY.image) copyPicture(tools.previousElementSibling?.querySelector('table'), doc);
  else {
    copyOut(how === TABLE_COPY.markdown ? tableMarkdown(table) : tableText(table), source);
    showToast({ text: COPIED }, doc);
  }
  return true;
}

/**
 * The table, as the page draws it, to the clipboard as a picture.
 * @param {HTMLTableElement | null | undefined} table
 * @param {Document} doc
 */
function copyPicture(table, doc) {
  const clipboard = systemClipboard(); // the window it was clicked in, before the focus can move
  const failed = () => showToast({ text: FAILED, state: TOAST.failed }, doc);
  if (!table) return failed();
  // The picture is handed over as a promise: the click still counts as the user's when the clipboard takes it.
  const picture = pictureOf(table);
  clipboard.write([new ClipboardItem({ [PNG]: picture })])
    .then(() => showToast({ text: COPIED }, doc), failed);
}

/**
 * A picture of the table: its cells' words, colours and lines as the page draws them, on the view's background.
 * @param {HTMLTableElement} table
 * @returns {Promise<Blob>}
 */
function pictureOf(table) {
  const view = table.ownerDocument.defaultView ?? window;
  const rows = [...table.rows].map(row => [...row.cells].map(cell => pictureCell(cell, view)));
  const canvas = table.ownerDocument.createElement('canvas');
  const pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext(CANVAS_2D));
  const columns = Math.max(...rows.map(row => row.length));
  const widths = Array.from({ length: columns }, (_, i) => Math.max(...rows.map(row => (row[i] ? cellWidth(pen, row[i]) : 0))));
  const heights = rows.map(row => Math.max(...row.map(cell => lineHeight(pen, cell) + 2 * cell.padY)));
  const width = widths.reduce((a, b) => a + b, 0) + 2 * MARGIN;
  const height = heights.reduce((a, b) => a + b, 0) + 2 * MARGIN;
  const scale = Math.max(LEAST_SCALE, view.devicePixelRatio || 1);
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  pen.scale(scale, scale);
  pen.fillStyle = backgroundOf(table, view);
  pen.fillRect(0, 0, width, height);
  drawCells(pen, rows, widths, heights, borderOf(table, view));
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(FAILED))), PNG));
}

/**
 * Draws each cell: its background, its words where its column puts them, and its lines.
 * @param {CanvasRenderingContext2D} pen
 * @param {PictureCell[][]} rows
 * @param {number[]} widths
 * @param {number[]} heights
 * @param {string} border
 */
function drawCells(pen, rows, widths, heights, border) {
  let y = MARGIN;
  rows.forEach((row, r) => {
    let x = MARGIN;
    widths.forEach((w, i) => {
      const cell = row[i];
      if (cell && cell.back !== NO_COLOUR) {
        pen.fillStyle = cell.back;
        pen.fillRect(x, y, w, heights[r]);
      }
      if (cell) drawWords(pen, cell, x, y, w);
      pen.strokeStyle = border;
      pen.lineWidth = 1;
      pen.strokeRect(Math.round(x) + HALF_PIXEL, Math.round(y) + HALF_PIXEL, Math.round(w), Math.round(heights[r]));
      x += w;
    });
    y += heights[r];
  });
}

/**
 * A cell's words, placed in it as its column is aligned.
 * @param {CanvasRenderingContext2D} pen
 * @param {PictureCell} cell
 * @param {number} x
 * @param {number} y
 * @param {number} width
 */
function drawWords(pen, cell, x, y, width) {
  pen.font = cell.font;
  pen.fillStyle = cell.colour;
  pen.textBaseline = 'top';
  const words = pen.measureText(cell.text).width;
  const room = width - 2 * cell.padX - words;
  const shift = cell.align === ALIGN.right ? room : cell.align === ALIGN.centre ? room / 2 : 0;
  pen.fillText(cell.text, x + cell.padX + shift, y + cell.padY);
}

/**
 * How the page draws a cell.
 * @param {HTMLTableCellElement} cell
 * @param {Window} view
 * @returns {PictureCell}
 */
function pictureCell(cell, view) {
  const style = view.getComputedStyle(cell);
  return {
    text: (cell.textContent ?? '').trim(),
    font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
    colour: style.color,
    back: style.backgroundColor,
    align: style.textAlign,
    padX: parseFloat(style.paddingLeft) || 0,
    padY: parseFloat(style.paddingTop) || 0,
  };
}

/**
 * The width a cell takes: its words and its padding.
 * @param {CanvasRenderingContext2D} pen
 * @param {PictureCell} cell
 */
function cellWidth(pen, cell) {
  pen.font = cell.font;
  return Math.ceil(pen.measureText(cell.text).width + 2 * cell.padX);
}

/**
 * How tall a line of a cell's words is.
 * @param {CanvasRenderingContext2D} pen
 * @param {PictureCell} cell
 */
function lineHeight(pen, cell) {
  pen.font = cell.font;
  const m = pen.measureText(cell.text || 'M');
  return Math.ceil(m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
}

/**
 * The colour behind the table: the first background under it that isn't see-through.
 * @param {Element} table
 * @param {Window} view
 */
function backgroundOf(table, view) {
  for (let el = /** @type {Element | null} */ (table); el; el = el.parentElement) {
    const back = view.getComputedStyle(el).backgroundColor;
    if (back !== NO_COLOUR) return back;
  }
  return view.getComputedStyle(table.ownerDocument.body).backgroundColor;
}

/**
 * The colour of the table's lines.
 * @param {HTMLTableElement} table
 * @param {Window} view
 */
function borderOf(table, view) {
  const cell = table.rows[0]?.cells[0];
  return cell ? view.getComputedStyle(cell).borderTopColor : view.getComputedStyle(table).color;
}
