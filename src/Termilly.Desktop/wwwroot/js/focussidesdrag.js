// @ts-check
// What stands beside a chat in Focus moves by dragging a heading, up and down and to the other side: a line shows where
// it lands. Unlike a list's items (js/listdrag.js) it goes between two lists, and to the free room under either's last.

import { targetOf, MOVE_EFFECT } from './dom.js';
import { DROP_BEFORE, DROP_AFTER } from './listdrag.js';
import { ITEM, HANDLE } from './focussideitems.js';
import { CHAT_SIDE, withPlaced } from './focussiderules.js';
import { chatSides, setChatSides } from './focussidelayout.js';

/** What a drag carries: the item, under a type of its own so nothing else takes it for text. */
const DRAG_TYPE = 'application/x-termilly-beside';
/** A side's class while an item is dragged over it with nothing there to draw the line at. */
const DROP_HERE = 'drop-here';

/** The items a side shows. @param {HTMLElement} side */
const itemsOf = side => /** @type {HTMLElement[]} */ ([...side.querySelectorAll(`[${ITEM}]`)]);

/** The item a drop at this height lands before; undefined for last. @param {HTMLElement[]} items @param {number} y */
export const landsBefore = (items, y) => items.find(item => {
  const box = item.getBoundingClientRect();
  return y < box.top + box.height / 2;
});

/** @param {HTMLElement} side */
function clearLines(side) {
  side.classList.remove(DROP_HERE);
  for (const item of itemsOf(side)) item.classList.remove(DROP_BEFORE, DROP_AFTER);
}

/** The keyboard stays where it was: a heading's press can't be held back, as nothing could be dragged then. @param {MouseEvent} e */
function keepFocus(e) {
  const had = /** @type {HTMLElement | null} */ (targetOf(e).ownerDocument.activeElement);
  setTimeout(() => had?.focus({ preventScroll: true }));
}

/** A press on a side: on a heading it may start a drag, anywhere else it leaves the keyboard in the prompt box. @param {MouseEvent} e */
export const pressSide = e => (targetOf(e).closest(`.${HANDLE}`) ? keepFocus(e) : e.preventDefault());

/**
 * Lets the items of a chat's two sides be dragged.
 * @param {{ left: HTMLElement, right: HTMLElement }} sides
 */
export function wireSidesDrag(sides) {
  const both = [CHAT_SIDE.left, CHAT_SIDE.right];
  /** @type {string | null} */
  let dragged = null;
  const clear = () => both.forEach(side => clearLines(sides[side]));
  for (const side of both) {
    const el = sides[side];
    el.addEventListener('dragstart', e => {
      const handle = targetOf(e).closest(`.${HANDLE}`), item = /** @type {HTMLElement | null} */ (handle?.closest(`[${ITEM}]`) ?? null);
      if (!item || !e.dataTransfer) return;
      e.stopPropagation();
      dragged = item.getAttribute(ITEM);
      e.dataTransfer.effectAllowed = MOVE_EFFECT;
      e.dataTransfer.setData(DRAG_TYPE, dragged ?? '');
    });
    el.addEventListener('dragend', () => { dragged = null; clear(); });
    // Files dragged over it are the terminal's, as everywhere on it.
    const isOurs = (/** @type {DragEvent} */ e) => !!dragged && !!e.dataTransfer?.types.includes(DRAG_TYPE);
    el.addEventListener('dragover', e => {
      if (!isOurs(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = MOVE_EFFECT;
      clear();
      const items = itemsOf(el), before = landsBefore(items, e.clientY);
      if (before) before.classList.add(DROP_BEFORE);
      else if (items.length) items[items.length - 1].classList.add(DROP_AFTER);
      else el.classList.add(DROP_HERE);
    });
    el.addEventListener('dragleave', e => { if (!el.contains(/** @type {Node | null} */ (e.relatedTarget))) clear(); });
    el.addEventListener('drop', e => {
      if (!isOurs(e) || !dragged) return;
      e.preventDefault();
      e.stopPropagation();
      const now = chatSides(), next = withPlaced(now, dragged, side, landsBefore(itemsOf(el), e.clientY)?.getAttribute(ITEM) ?? null);
      dragged = null;
      clear();
      if (next !== now) setChatSides(next);
    });
  }
}
