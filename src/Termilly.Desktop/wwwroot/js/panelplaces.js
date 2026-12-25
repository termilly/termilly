// @ts-check
// The panels Alt+arrows select (js/panelfocus.js): each adds itself with its first control. Selected, the panel itself has
// the focus and nothing in it is chosen yet; Tab then goes to the control last used there, else to that first one.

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

/** What counts as used: not a page or box that only a script gives the focus. */
const USABLE = 'button, input, textarea, select, a[href], [role], [contenteditable], [tabindex]:not([tabindex="-1"])';

/** @type {PanelPlace[]} */
const panels = [];
/** The control last used in each panel or window: the element, and what finds it again once it's drawn anew. */
/** @type {WeakMap<HTMLElement, { control: HTMLElement, key: string | null }>} */
const lastUsed = new WeakMap();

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

/** @param {Element} el */
const dataAttributes = el => [...el.attributes].filter(a => a.name.startsWith('data-'));

/**
 * Whether an element is told apart only by its number in a list (a file's row): drawn again, that number can be another
 * file's.
 * @param {Element} el
 */
function isNumbered(el) {
  const data = dataAttributes(el);
  return data.length > 0 && data.every(({ value }) => /^\d+$/.test(value));
}

/**
 * Whether a control is, or is in, a row known only by its number.
 * @param {HTMLElement} control
 * @param {HTMLElement} within
 */
function inNumberedRow(control, within) {
  for (let el = /** @type {HTMLElement | null} */ (control); el && el !== within; el = el.parentElement) {
    if (isNumbered(el)) return true;
  }
  return false;
}

/**
 * Remembers the control that got the focus in a panel, or in what a window of its own shows. One in a numbered row isn't:
 * coming back could land on another file's Delete.
 * @param {HTMLElement} el
 * @param {HTMLElement} control
 */
export function noteUsed(el, control) {
  if (control === el || !control.matches(USABLE)) return;
  if (inNumberedRow(control, el)) lastUsed.delete(el);
  else lastUsed.set(el, { control, key: controlKey(control, el) });
}

/** @param {HTMLElement} el */
function focusLastIn(el) {
  const last = lastUsed.get(el);
  if (!last) return;
  const { control, key } = last;
  // Still there, and for the same thing: a list drawn again gives a row's element to another one.
  const same = el.contains(control) && canFocus(control) && controlKey(control, el) === key;
  (same ? control : findAgain(el, key))?.focus();
}

/**
 * Tab on a selected panel: the focus to the control last used in it, else to its first. False when what has the keys isn't
 * one, or nothing in it takes the focus: Tab is the browser's then.
 * @param {HTMLElement} target
 */
export function enterPanel(target) {
  if (!target.classList.contains(SELECTABLE)) return false;
  const panel = panels.find(p => p.el === target);
  const entered = () => target.ownerDocument.activeElement !== target;
  focusLastIn(target);
  if (!entered()) panel?.focusFirst?.();
  if (!entered()) focusFirstIn(target);
  return entered();
}

/**
 * An element's data as a selector; '' when it has none.
 * @param {Element} el
 */
const dataOf = el => dataAttributes(el).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');

/**
 * A selector for the control that stands for the same thing after a redraw: its id, or its data and that of the box around
 * it. Null when it has neither.
 * @param {HTMLElement} control
 * @param {Element} within the panel or list it's in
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
 * The control a key stands for, when just one has it: of several alike there's no telling which it was.
 * @param {Element} within what the key was made in
 * @param {string | null} key
 */
function findAgain(within, key) {
  if (!key) return undefined;
  // The selector also finds those with more data (a terminal's subagents have its row's): the whole key has to match.
  const alike = /** @type {HTMLElement[]} */ ([...within.querySelectorAll(key)]).filter(el => canFocus(el) && controlKey(el, within) === key);
  return alike.length === 1 ? alike[0] : undefined;
}

/**
 * Draws a list again with the focus kept: when its row was replaced, the row for the same thing has it.
 * @param {HTMLElement} list
 * @param {() => void} draw
 */
export function keepingFocus(list, draw) {
  const had = /** @type {HTMLElement | null} */ (document.activeElement);
  const key = had && list.contains(had) ? controlKey(had, list) : null;
  draw();
  if (key && !list.contains(document.activeElement)) findAgain(list, key)?.focus();
}
