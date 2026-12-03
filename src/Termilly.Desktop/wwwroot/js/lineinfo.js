// @ts-check
// Time and line numbers: a column left of a terminal's output with the time each line arrived and its number
// (linetimes.js keeps them). Settings › Terminal turns it on for new terminals; a terminal's menu turns it on or off
// for that terminal, which keeps its choice after a restart. Lines are kept either way, so turning it on shows the
// lines already there. A full-screen program's screen (vim, less) leaves the column empty.

import { state, emit, persist, EVENTS } from './store.js';
import { LineTimes } from './linetimes.js';
import { XTERM_SCREEN } from './dom.js';

/** The column's class, and the class on the terminal (xterm's element) that shows it. */
const COLUMN = 'line-info';
const SHOWN = 'with-line-info';
/** The room the column takes, which the terminal's padding leaves (css/panes.css). */
const WIDTH = '--line-info-width';
/** The column's width in characters, besides the number's digits: the time, and the space after it. */
const TIME_CHARS = 9;
/** Numbers get room for this many digits at least, so the column doesn't widen in a terminal's first lines. */
const MIN_DIGITS = 4;
/** The column's text against the terminal's: a little smaller, so it reads as a margin. */
const FONT_SCALE = 0.85;
const TWO_DIGITS = 2;

/** The menu item's label. */
export const LINE_INFO_LABEL = 'Time and line numbers';

/**
 * Whether a terminal shows the column.
 * @param {Tab} tab
 */
const shown = tab => tab.timeAndLineNumbers === true;

/** @typedef {{ times: LineTimes, column: HTMLElement, fit: () => void, frame: number }} View */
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
 * or one from before this setting) takes Settings'.
 * @param {Tab} tab
 * @param {any} term xterm, opened
 * @param {() => void} fit fits the terminal to its pane again
 */
export function wireLineInfo(tab, term, fit) {
  tab.timeAndLineNumbers ??= state.settings.terminal.timeAndLineNumbers === true;
  const column = term.element.ownerDocument.createElement('div');
  column.className = COLUMN;
  term.element.append(column);
  /** @type {View} */
  const view = { times: new LineTimes(term, Date.now), column, fit, frame: 0 };
  views.set(tab, view);
  const later = () => {
    if (!view.frame) view.frame = requestAnimationFrame(() => { view.frame = 0; draw(tab, term); });
  };
  term.onRender(later);
  term.onScroll(later);
  term.buffer.onBufferChange(later);
  show(tab, term);
}

/**
 * Turns the column on or off for one terminal.
 * @param {Tab} tab
 */
export function toggleLineInfo(tab) {
  tab.timeAndLineNumbers = !shown(tab);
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
  else term.element.style.removeProperty(WIDTH);
  view.fit();
}

/**
 * Writes the time and number of each row in view; rows a line wraps onto, and rows not written yet, stay empty.
 * @param {Tab} tab
 * @param {any} term
 */
function draw(tab, term) {
  const view = views.get(tab);
  if (!view || !shown(tab) || !term.element) return;
  const digits = Math.max(MIN_DIGITS, String(view.times.count).length);
  size(view, term, digits);
  const buffer = term.buffer.active;
  const own = buffer === term.buffer.normal;
  const lines = [];
  for (let i = 0; i < term.rows; i++) {
    const line = own ? view.times.lineAt(buffer.viewportY + i) : null;
    lines.push(line ? `${clockTime(line.at)} ${String(line.number).padStart(digits)}` : '');
  }
  view.column.textContent = lines.join('\n');
}

/**
 * Lines the column up with the terminal's rows, in its font, and makes room for it (fitting the terminal again
 * when that changes).
 * @param {View} view
 * @param {any} term
 * @param {number} digits
 */
function size(view, term, digits) {
  const { column } = view;
  const screen = term.element.querySelector(XTERM_SCREEN);
  column.style.fontFamily = term.options.fontFamily;
  column.style.fontSize = `${term.options.fontSize * FONT_SCALE}px`;
  column.style.width = `${TIME_CHARS + digits}ch`;
  column.style.top = `${screen?.offsetTop ?? 0}px`;
  column.style.lineHeight = `${(screen?.clientHeight ?? 0) / term.rows}px`;
  const width = `${column.offsetWidth}px`;
  if (term.element.style.getPropertyValue(WIDTH) === width) return;
  term.element.style.setProperty(WIDTH, width);
  view.fit();
}

/**
 * The terminal menu's item, once the terminal is open.
 * @param {Tab} tab
 * @returns {import('./popups.js').MenuEntry[]}
 */
export const lineInfoMenuItems = tab => (views.has(tab) ? [{ label: LINE_INFO_LABEL, checked: shown(tab), action: () => toggleLineInfo(tab) }] : []);
