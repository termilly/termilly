// @ts-check
// Line times and line numbers: a column left of a terminal's output with the time each line arrived, its number, or
// both (linetimes.js keeps them). Each is a setting of its own: Settings › Terminal turns it on for new terminals, a
// terminal's menu turns it on or off for that terminal, which keeps its choice after a restart. Lines are kept either
// way, so turning one on shows the lines already there. A full-screen program's screen (vim, less) leaves the column
// empty.

import { state, emit, persist, EVENTS } from './store.js';
import { LineTimes } from './linetimes.js';
import { XTERM_SCREEN } from './dom.js';

/**
 * What the column can show: the name of its setting (Settings' terminal group) and of the terminal's own choice, and
 * its menu label.
 */
export const LINE_PART = Object.freeze({
  times: Object.freeze({ key: /** @type {'lineTimes'} */ ('lineTimes'), label: 'Line times' }),
  numbers: Object.freeze({ key: /** @type {'lineNumbers'} */ ('lineNumbers'), label: 'Line numbers' }),
});
/** @typedef {typeof LINE_PART.times | typeof LINE_PART.numbers} LinePart */
const PARTS = [LINE_PART.times, LINE_PART.numbers];

/** The column's class, and the class on the terminal (xterm's element) that shows it. */
const COLUMN = 'line-info';
const SHOWN = 'with-line-info';
/** The room the column takes, which the terminal's padding leaves (css/panes.css). */
const WIDTH = '--line-info-width';
/** A time's characters ("14:05:09"). */
const TIME_CHARS = 8;
/** Numbers get room for this many digits at least, so the column doesn't widen in a terminal's first lines. */
const MIN_DIGITS = 4;
/** The column's text against the terminal's: a little smaller, so it reads as a margin. */
const FONT_SCALE = 0.85;
const TWO_DIGITS = 2;

/**
 * @param {Tab} tab
 * @param {LinePart} part
 */
const isOn = (tab, part) => tab[part.key] === true;
/** @param {Tab} tab */
const shown = tab => PARTS.some(part => isOn(tab, part));

/** @typedef {{ times: LineTimes, column: HTMLElement, fit: () => void, frame: number, frameWindow: Window | null, sizedFor: string }} View */
/** @type {WeakMap<Tab, View>} */
const views = new WeakMap();

/**
 * "14:05:09".
 * @param {number} ms
 */
const clockTime = ms => {
  const d = new Date(ms);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(TWO_DIGITS, '0')).join(':');
};

/**
 * Starts keeping an opened terminal's lines, and adds its column. A terminal without a choice of its own (a new one,
 * or one from before these settings) takes Settings'.
 * @param {Tab} tab
 * @param {any} term xterm, opened
 * @param {() => void} fit fits the terminal to its pane again
 */
export function wireLineInfo(tab, term, fit) {
  for (const part of PARTS) tab[part.key] ??= state.settings.terminal[part.key] === true;
  const column = term.element.ownerDocument.createElement('div');
  column.className = COLUMN;
  term.element.append(column);
  /** @type {View} */
  const view = { times: new LineTimes(term, Date.now), column, fit, frame: 0, frameWindow: null, sizedFor: '' };
  views.set(tab, view);
  // Drawn by the frame of the window it's in (a detached terminal has its own), and not while it has no column.
  // A frame asked of a window the terminal has left (a detached window closed) may never come: ask the new one.
  const later = () => {
    const win = term.element.ownerDocument.defaultView ?? window;
    if ((view.frame && view.frameWindow === win) || !shown(tab) || tab.phoneSize) return;
    if (view.frame) view.frameWindow?.cancelAnimationFrame(view.frame);
    view.frameWindow = win;
    view.frame = win.requestAnimationFrame(() => { view.frame = 0; draw(tab, term); });
  };
  term.onRender(later);
  term.onScroll(later);
  term.buffer.onBufferChange(later);
  show(tab, term);
}

/**
 * Turns line times or line numbers on or off for one terminal.
 * @param {Tab} tab
 * @param {LinePart} part
 */
export function toggleLinePart(tab, part) {
  tab[part.key] = !isOn(tab, part);
  const term = tab.view?.term;
  if (term) show(tab, term);
  emit(EVENTS.tab, tab);
  persist();
}

/**
 * Shows or hides the column as the terminal has it, and fits the terminal to the room left.
 * @param {Tab} tab
 * @param {any} term
 */
function show(tab, term) {
  const view = views.get(tab);
  if (!view) return;
  const on = shown(tab);
  term.element.classList.toggle(SHOWN, on);
  if (on) draw(tab, term);
  else {
    term.element.style.removeProperty(WIDTH);
    view.sizedFor = '';
  }
  view.fit();
}

/**
 * Writes the time and number of each row in view, as the terminal has them on; rows a line wraps onto, and rows not
 * written yet, stay empty.
 * @param {Tab} tab
 * @param {any} term
 */
function draw(tab, term) {
  const view = views.get(tab);
  if (!view || !shown(tab) || tab.phoneSize || !term.element) return;
  view.times.sync(); // a smaller scrollback (a workspace out of sight) drops lines without any output
  const times = isOn(tab, LINE_PART.times);
  const digits = isOn(tab, LINE_PART.numbers) ? Math.max(MIN_DIGITS, String(view.times.count).length) : 0;
  size(view, term, (times ? TIME_CHARS : 0) + digits + (times && digits ? 1 : 0));
  const buffer = term.buffer.active;
  const own = buffer === term.buffer.normal;
  const lines = [];
  for (let i = 0; i < term.rows; i++) {
    const line = own ? view.times.lineAt(buffer.viewportY + i) : null;
    lines.push(line ? [times ? clockTime(line.at) : '', digits ? String(line.number).padStart(digits) : ''].filter(Boolean).join(' ') : '');
  }
  view.column.textContent = lines.join('\n');
}

/**
 * Lines the column up with the terminal's rows, in its font, and makes room for it (fitting the terminal again
 * when that changes). Measuring lays the page out, so only when the font, the size or the column's characters
 * changed, not on every frame of output.
 * @param {View} view
 * @param {any} term
 * @param {number} chars
 */
function size(view, term, chars) {
  const { fontFamily, fontSize, lineHeight } = term.options;
  // The pixel ratio too: zoom or another screen changes the rows' height with the same font and size.
  const pixels = term.element.ownerDocument.defaultView?.devicePixelRatio;
  const sizedFor = [chars, fontFamily, fontSize, lineHeight, term.cols, term.rows, pixels].join('|');
  if (view.sizedFor === sizedFor) return;
  const { column } = view;
  const screen = term.element.querySelector(XTERM_SCREEN);
  column.style.fontFamily = fontFamily;
  column.style.fontSize = `${fontSize * FONT_SCALE}px`;
  column.style.width = `${chars}ch`;
  // From where the rows are drawn, not offsetTop: that counts from xterm's own wrapper around the screen and
  // misses the terminal's top padding.
  const rowsTop = screen ? screen.getBoundingClientRect().top - term.element.getBoundingClientRect().top - term.element.clientTop : 0;
  column.style.top = `${rowsTop}px`;
  column.style.lineHeight = `${(screen?.clientHeight ?? 0) / term.rows}px`;
  if (!column.offsetWidth) return; // not laid out (a hidden workspace): measured when it shows
  view.sizedFor = sizedFor;
  const width = `${column.offsetWidth}px`;
  if (term.element.style.getPropertyValue(WIDTH) === width) return;
  term.element.style.setProperty(WIDTH, width);
  view.fit();
}

/**
 * The terminal menu's items, once the terminal is open.
 * @param {Tab} tab
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const lineInfoMenuItems = tab => (views.has(tab)
  ? PARTS.map(part => ({ id: part.key, label: part.label, checked: isOn(tab, part), action: () => toggleLinePart(tab, part) }))
  : []);

/**
 * The terminal was reset (its shell started again): its screen starts over.
 * @param {Tab} tab
 */
export const resetLineInfo = tab => views.get(tab)?.times.reset();
