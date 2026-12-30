// @ts-check
// What stands beside a chat in Focus moves by dragging a heading, up and down and to the other side: a line shows where
// it lands. Unlike a list's items (js/listdrag.js) it goes between two lists, and to the free room under either's last.

import { targetOf, MOVE_EFFECT } from './dom.js';
import { DROP_BEFORE, DROP_AFTER } from './listdrag.js';
import { ITEM, HANDLE } from './focussideitems.js';
import { CHAT_SIDE, withPlaced } from './focussiderules.js';
import { chatSides, setChatSides } from './focussidelayout.js';

/** What can be dragged there: what a drag of it carries, the attribute it's known by, where else it can come from, which one a
 * press is on ('' for none), and what a drop does.
 * @typedef {{ type: string, item: string, from?: HTMLElement[], dragged: (target: Element) => string, place: (id: string, side: import('./focussiderules.js').Side, before: string | null) => void }} Kind */

/** What a drag carries: the item, under a type of its own so nothing else takes it for text. */
const DRAG_TYPE = 'application/x-termilly-beside';
/** A side's class while an item is dragged over it with nothing there to draw the line at. */
const DROP_HERE = 'drop-here';

/** What's being dragged and what its drop does: from a chat it can land beside another's sides (js/besideowner.js). @type {{ type: string, id: string, place: Kind['place'] } | null} */
let held = null;

/** What of a kind a side shows. @param {HTMLElement} side @param {string} item */
const itemsOf = (side, item) => /** @type {HTMLElement[]} */ ([...side.querySelectorAll(`[${item}]`)]);

/** The item a drop at this height lands before; undefined for last. @param {HTMLElement[]} items @param {number} y */
export const landsBefore = (items, y) => items.find(item => {
  const box = item.getBoundingClientRect();
  return y < box.top + box.height / 2;
});

/** @param {HTMLElement} side @param {string} item */
function clearLines(side, item) {
  side.classList.remove(DROP_HERE);
  for (const el of itemsOf(side, item)) el.classList.remove(DROP_BEFORE, DROP_AFTER);
}

/** The keyboard stays where it was: a heading's press can't be held back, as nothing could be dragged then. @param {MouseEvent} e */
function keepFocus(e) {
  const had = /** @type {HTMLElement | null} */ (targetOf(e).ownerDocument.activeElement);
  setTimeout(() => had?.focus({ preventScroll: true }));
}

/** A press on a side: on a heading or a pinned prompt it may start a drag, anywhere else it leaves the keyboard in the prompt box. @param {MouseEvent} e */
export const pressSide = e => (targetOf(e).closest('[draggable="true"]') ? keepFocus(e) : e.preventDefault());

/**
 * Lets the items of a chat's two sides be dragged.
 * @param {{ left: HTMLElement, right: HTMLElement }} sides
 * @param {Tab} tab the chat's
 */
export const wireSidesDrag = (sides, tab) => wireDrag(sides, {
  type: DRAG_TYPE, item: ITEM,
  dragged: target => target.closest(`.${HANDLE}`)?.closest(`[${ITEM}]`)?.getAttribute(ITEM) ?? '',
  place: (id, side, before) => {
    const now = chatSides(tab), next = withPlaced(now, id, side, before);
    if (next !== now) setChatSides(next, tab);
  },
});

/**
 * Lets one kind of thing be dragged to a chat's two sides, and between them.
 * @param {{ left: HTMLElement, right: HTMLElement }} sides
 * @param {Kind} kind
 */
export function wireDrag(sides, { type, item, from = [], dragged: draggedAt, place }) {
  const both = [CHAT_SIDE.left, CHAT_SIDE.right];
  const clear = () => both.forEach(side => clearLines(sides[side], item));
  for (const el of [sides.left, sides.right, ...from]) {
    el.addEventListener('dragstart', e => {
      const id = draggedAt(targetOf(e));
      if (!id || !e.dataTransfer) return;
      e.stopPropagation();
      held = { type, id, place };
      e.dataTransfer.effectAllowed = MOVE_EFFECT;
      e.dataTransfer.setData(type, id);
    });
    el.addEventListener('dragend', () => { held = null; clear(); });
  }
  for (const side of both) {
    const el = sides[side];
    // Files dragged over it are the terminal's, as everywhere on it.
    const isOurs = (/** @type {DragEvent} */ e) => held?.type === type && !!e.dataTransfer?.types.includes(type);
    el.addEventListener('dragover', e => {
      if (!isOurs(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = MOVE_EFFECT;
      clear();
      const items = itemsOf(el, item), before = landsBefore(items, e.clientY);
      if (before) before.classList.add(DROP_BEFORE);
      else if (items.length) items[items.length - 1].classList.add(DROP_AFTER);
      else el.classList.add(DROP_HERE);
    });
    el.addEventListener('dragleave', e => { if (!el.contains(/** @type {Node | null} */ (e.relatedTarget))) clear(); });
    el.addEventListener('drop', e => {
      if (!isOurs(e) || !held) return;
      e.preventDefault();
      e.stopPropagation();
      const { id, place: put } = held, before = landsBefore(itemsOf(el, item), e.clientY)?.getAttribute(item) ?? null;
      held = null;
      clear();
      put(id, side, before);
    });
  }
}
