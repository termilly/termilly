// @ts-check
// The panels Alt+arrows select (js/panelfocus.js): each adds itself with its first control. Selected, the panel itself has
// the focus and nothing in it is chosen yet; Tab then goes to that control.

/**
 * @typedef {object} PanelPlace
 * @property {HTMLElement} el
 * @property {() => void} [focusFirst] the focus to its first control; without one, its first editor, else its first control
 */

/** What can have the focus, and what of it is typed in. */
const EDITOR = 'input:not([type="checkbox"], [type="radio"], [type="file"]), textarea, [contenteditable]:not([contenteditable="false"])';
const CONTROL = 'button, input, textarea, select, a[href], [tabindex], [contenteditable]';
/** The class of what's been selected (css/windows.css). */
const SELECTABLE = 'selectable-panel';

/** @type {PanelPlace[]} */
const panels = [];

/** What uses Alt+arrows itself at times (the Git window, going from conflict to conflict). @type {Array<(e: KeyboardEvent) => boolean>} */
const users = [];
/** @param {(e: KeyboardEvent) => boolean} uses whether it uses this key now */
export const keepAltArrows = uses => void users.push(uses);
/** @param {KeyboardEvent} e */
export const usesKey = e => users.some(uses => uses(e));

/** @param {PanelPlace} panel */
export const addPanel = panel => void panels.push(panel);

/** Whether an element can take the focus now: on screen and not disabled. @param {Element} control */
export const canFocus = control => control.matches(CONTROL) && !(/** @type {HTMLButtonElement} */ (control).disabled) && control.getClientRects().length > 0;

/** The panels on screen in the main window (one in a window of its own isn't). */
export const panelsShown = () => panels.filter(({ el }) => {
  const { width, height } = el.getBoundingClientRect();
  return el.ownerDocument === document && width > 0 && height > 0;
});

/**
 * The panel an element is in, or null.
 * @param {EventTarget | null} target
 */
export const panelOf = target => panels.find(({ el }) => el.contains(/** @type {Node | null} */ (target))) ?? null;

/**
 * Selects a panel, or what a window of its own shows: it has the focus itself. False when it didn't take it.
 * @param {HTMLElement} el
 */
export function selectPanel(el) {
  if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
  el.classList.add(SELECTABLE);
  el.focus({ preventScroll: true });
  return el.ownerDocument.activeElement === el;
}

/**
 * The focus to the first editor that takes it, else the first control that does: only trying tells for one that's
 * invisible or in an inert part.
 * @param {HTMLElement} el
 */
function focusFirstIn(el) {
  for (const control of /** @type {HTMLElement[]} */ ([...el.querySelectorAll(EDITOR), ...el.querySelectorAll(CONTROL)])) {
    if (!canFocus(control)) continue;
    control.focus();
    if (el.ownerDocument.activeElement === control) return;
  }
}

/**
 * Tab on a selected panel: the focus to its first control. False when what has the keys isn't one, or
 * nothing in it takes the focus: Tab is the browser's then.
 * @param {HTMLElement} target
 */
export function enterPanel(target) {
  if (!target.classList.contains(SELECTABLE)) return false;
  const panel = panels.find(p => p.el === target);
  const entered = () => target.ownerDocument.activeElement !== target;
  panel?.focusFirst?.();
  if (!entered()) focusFirstIn(target);
  return entered();
}

/**
 * An element's data as a selector; '' when it has none.
 * @param {Element} el
 */
const dataOf = el => [...el.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');

/**
 * A selector for the control that stands for the same thing after a redraw: its id, or its data and that of the box around
 * it. Null when it has neither.
 * @param {HTMLElement} control
 * @param {Element} within the list it's in
 */
function controlKey(control, within) {
  if (control.id) return `#${CSS.escape(control.id)}`;
  const data = dataOf(control);
  if (!data) return null;
  let around = control.parentElement;
  while (around && around !== within && !dataOf(around)) around = around.parentElement;
  const box = around && around !== within ? `${dataOf(around)} ` : '';
  return box + control.tagName.toLowerCase() + data;
}

/**
 * Draws a list again with the focus kept: when its row was replaced, the row for the same thing has it. Of several alike
 * none does: there's no telling which it was.
 * @param {HTMLElement} list
 * @param {() => void} draw
 */
export function keepingFocus(list, draw) {
  const had = /** @type {HTMLElement | null} */ (document.activeElement);
  const key = had && list.contains(had) ? controlKey(had, list) : null;
  draw();
  if (!key || list.contains(document.activeElement)) return;
  // The selector also finds those with more data (a terminal's subagents have its row's): the whole key has to match.
  const alike = /** @type {HTMLElement[]} */ ([...list.querySelectorAll(key)]).filter(el => canFocus(el) && controlKey(el, list) === key);
  if (alike.length === 1) alike[0].focus();
}
