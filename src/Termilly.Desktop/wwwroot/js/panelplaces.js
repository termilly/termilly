// @ts-check
// The panels Alt+arrows go to (js/panelfocus.js): each adds itself with its main control. The control last used in a
// panel is remembered, so the focus comes back to it, also after the panel was drawn again.

/**
 * @typedef {object} PanelPlace
 * @property {HTMLElement} el
 * @property {() => void} focusMain the focus to its first main control, when none was used yet (or that one is gone)
 * @property {() => Element | null} [shown] the part of it on screen, when it has several
 */

/** What can have the focus: a row's data can be on the box around it too. */
const FOCUSABLE = 'button, input, textarea, select, a[href], [tabindex], [contenteditable]';

/** @type {PanelPlace[]} */
const panels = [];
/** Each panel's control last used: the element, and what finds it again once it's drawn anew. */
/** @type {WeakMap<HTMLElement, { control: HTMLElement, key: string | null }>} */
const lastUsed = new WeakMap();

/**
 * An element's data as a selector; '' when it has none.
 * @param {Element} el
 */
const dataOf = el => [...el.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');

/**
 * A selector for the control that stands for the same thing after a redraw: its id, or its data and that of the box around
 * it (a task's own button has the same data as the next task's). Null when it has neither.
 * @param {HTMLElement} control
 * @param {Element} within the panel or list it's in
 */
export function controlKey(control, within) {
  if (control.id) return `#${CSS.escape(control.id)}`;
  const data = dataOf(control);
  if (!data) return null;
  let around = control.parentElement;
  while (around && around !== within && !dataOf(around)) around = around.parentElement;
  const box = around && around !== within ? `${dataOf(around)} ` : '';
  return box + control.tagName.toLowerCase() + data;
}

/** Whether an element can take the focus now: on screen and not disabled. @param {Element} control */
export const canFocus = control => control.matches(FOCUSABLE) && !(/** @type {HTMLButtonElement} */ (control).disabled) && control.getClientRects().length > 0;

/**
 * The control a key stands for, when just one has it: of several alike there's no telling which it was.
 * @param {ParentNode} within
 * @param {string | null} key
 * @param {Element} root what the key was made in
 */
function findAgain(within, key, root) {
  if (!key) return undefined;
  // The selector also finds those with more data (a terminal's subagents have its row's): the whole key has to match.
  const alike = /** @type {HTMLElement[]} */ ([...within.querySelectorAll(key)]).filter(el => canFocus(el) && controlKey(el, root) === key);
  return alike.length === 1 ? alike[0] : undefined;
}

/** @param {PanelPlace} panel */
export function addPanel(panel) {
  panels.push(panel);
  panel.el.addEventListener('focusin', e => {
    const control = /** @type {HTMLElement} */ (e.target);
    // The panel itself has the keys (File Explorer's tree): that's no control to come back to.
    if (control === panel.el) lastUsed.delete(panel.el);
    else lastUsed.set(panel.el, { control, key: controlKey(control, panel.el) });
  });
}

/** The panels on screen in this window (one in a window of its own isn't). */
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
 * The focus into a panel: the control last used there, else its main one. False when neither took it.
 * @param {PanelPlace} panel
 */
export function focusPanel(panel) {
  const within = panel.shown?.() ?? panel.el;
  const last = lastUsed.get(panel.el);
  // Still there, and for the same thing: a list drawn again gives a row's element to another one.
  const same = last && within.contains(last.control) && canFocus(last.control) && controlKey(last.control, panel.el) === last.key ? last.control : undefined;
  const control = same ?? findAgain(within, last?.key ?? null, panel.el);
  control?.focus();
  // None used yet, or it didn't take the focus.
  if (!control || document.activeElement !== control) panel.focusMain();
  return panel.el.contains(document.activeElement);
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
  if (key && !list.contains(document.activeElement)) findAgain(list, key, list)?.focus();
}
