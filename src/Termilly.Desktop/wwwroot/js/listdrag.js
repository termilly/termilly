// @ts-check
// Items of a list move by dragging: a line shows where the dragged one lands, before another item or after the last.
// The sidebar's groups (js/sidebargroupdrag.js) and its workspaces (js/workspacedrag.js) move so.

import { targetOf } from './dom.js';

/** The line over the item the dragged one lands before, or under the last item when it lands at the end. */
export const DROP_BEFORE = 'drop-before';
export const DROP_AFTER = 'drop-after';
const MOVE = 'move';
/** Files dragged in from outside the app: never an item, whatever was dragged last. */
const FILES = 'Files';
/** A name being typed in the dragged part (a workspace's rename): the mouse selects its text there, nothing is dragged. */
const TYPING = 'input';

/**
 * @typedef {object} ListDrag
 * @property {string} item the items' selector
 * @property {string} attribute the attribute that carries an item's id
 * @property {string} handle the part an item is dragged by (it is draggable in the markup)
 * @property {string} type what a drag carries its id under, a type of its own so nothing else takes it for text
 * @property {(id: string, beforeId: string | null) => void} move the dragged item dropped: before another, or last
 */

/**
 * Where a drop over an item lands: before it in its top half, before the next item in its bottom half, last when
 * there is no next one.
 * @param {HTMLElement} over @param {DragEvent} e @param {string} item the items' selector
 * @returns {{ before: HTMLElement | null, last: HTMLElement | null }}
 */
function dropPlace(over, e, item) {
  const box = over.getBoundingClientRect();
  if (e.clientY < box.top + box.height / 2) return { before: over, last: null };
  const next = /** @type {HTMLElement | null} */ (over.nextElementSibling?.matches(item) ? over.nextElementSibling : null);
  return next ? { before: next, last: null } : { before: null, last: over };
}

/** @param {HTMLElement} list */
function clearDropLines(list) {
  for (const el of list.querySelectorAll(`.${DROP_BEFORE}, .${DROP_AFTER}`)) el.classList.remove(DROP_BEFORE, DROP_AFTER);
}

/**
 * Lets a list's items be dragged to another place.
 * @param {HTMLElement} list
 * @param {ListDrag} drag
 */
export function wireListDrag(list, { item, attribute, handle, type, move }) {
  /** The item being dragged. @type {string | null} */
  let dragged = null;
  /** @param {DragEvent} e */
  const itemAt = e => (e.dataTransfer?.types.includes(FILES) ? null : /** @type {HTMLElement | null} */ (targetOf(e).closest?.(item) ?? null));
  /** @param {HTMLElement} over @param {DragEvent} e */
  const placeOf = (over, e) => dropPlace(over, e, item);
  const clearLines = () => clearDropLines(list);
  const done = () => {
    dragged = null;
    clearLines();
  };
  // On the document: a handle the list redrew away mid-drag still ends it, and any other drag starts afresh.
  document.addEventListener('dragstart', e => {
    const held = list.contains(targetOf(e)) ? /** @type {HTMLElement | null} */ (targetOf(e).closest?.(handle) ?? null) : null;
    if (held?.querySelector(TYPING)) return void e.preventDefault();
    dragged = held ? itemAt(e)?.getAttribute(attribute) ?? null : null;
    if (dragged && e.dataTransfer) {
      e.dataTransfer.effectAllowed = MOVE;
      e.dataTransfer.setData(type, dragged);
    }
  }, true);
  document.addEventListener('dragend', done, true);
  list.addEventListener('dragover', e => {
    if (!dragged) return;
    const over = itemAt(e);
    if (!over) return void clearLines();
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = MOVE;
    const { before, last } = placeOf(over, e);
    clearLines();
    before?.classList.add(DROP_BEFORE);
    last?.classList.add(DROP_AFTER);
  });
  list.addEventListener('drop', e => {
    const over = dragged ? itemAt(e) : null;
    if (!dragged || !over) return;
    e.preventDefault();
    const { before } = placeOf(over, e);
    const id = dragged;
    done();
    move(id, before?.getAttribute(attribute) ?? null);
  });
  // Off the list altogether: no line, as a drop there does nothing.
  list.addEventListener('dragleave', e => {
    if (dragged && !list.contains(/** @type {Node | null} */ (e.relatedTarget))) clearLines();
  });
}
