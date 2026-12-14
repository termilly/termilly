// @ts-check
// The groups under the workspace list move by dragging a heading: a line shows where it lands, above another group or
// below the last. The order is saved with the sidebar (js/sidebargroups.js).

import { targetOf } from './dom.js';
import { GROUP_ATTRIBUTE, moveGroup } from './sidebargroups.js';

/** The line over the group the dragged one lands before, or under the last group when it lands at the end. */
const DROP_BEFORE = 'drop-before';
const DROP_AFTER = 'drop-after';
const GROUP_SELECTOR = `[${GROUP_ATTRIBUTE}]`;
/** What a drag carries: the group's id, under a type of its own so nothing else takes it for text. */
const DRAG_TYPE = 'application/x-termilly-group';
const MOVE = 'move';
const HEADING = '.sg-head';
/** Files dragged in from outside the app: never a group, whatever was dragged last. */
const FILES = 'Files';

/** The group being dragged. @type {string | null} */
let dragged = null;

/** The group under a drag of a heading. @param {DragEvent} e */
const groupAt = e => (e.dataTransfer?.types.includes(FILES) ? null : /** @type {HTMLElement | null} */ (targetOf(e).closest?.(GROUP_SELECTOR) ?? null));

/**
 * Where a drop over a group lands: before it in its top half, before the next group in its bottom half, last when
 * there is no next one.
 * @param {HTMLElement} over @param {DragEvent} e
 * @returns {{ before: HTMLElement | null, last: HTMLElement | null }}
 */
function placeOf(over, e) {
  const box = over.getBoundingClientRect();
  if (e.clientY < box.top + box.height / 2) return { before: over, last: null };
  const next = /** @type {HTMLElement | null} */ (over.nextElementSibling?.matches(GROUP_SELECTOR) ? over.nextElementSibling : null);
  return next ? { before: next, last: null } : { before: null, last: over };
}

/** @param {HTMLElement} list */
function clearLines(list) {
  for (const el of list.querySelectorAll(`.${DROP_BEFORE}, .${DROP_AFTER}`)) el.classList.remove(DROP_BEFORE, DROP_AFTER);
}

/**
 * Lets the groups in the workspace list be dragged to another place.
 * @param {HTMLElement} list
 */
export function wireGroupDrag(list) {
  const done = () => {
    dragged = null;
    clearLines(list);
  };
  // On the document: a heading the list redrew away mid-drag still ends it, and any other drag starts afresh.
  document.addEventListener('dragstart', e => {
    const group = targetOf(e).closest?.(HEADING) && list.contains(targetOf(e)) ? groupAt(e) : null;
    dragged = group?.getAttribute(GROUP_ATTRIBUTE) ?? null;
    if (dragged && e.dataTransfer) {
      e.dataTransfer.effectAllowed = MOVE;
      e.dataTransfer.setData(DRAG_TYPE, dragged);
    }
  }, true);
  document.addEventListener('dragend', done, true);
  list.addEventListener('dragover', e => {
    if (!dragged) return;
    const over = groupAt(e);
    if (!over) return void clearLines(list);
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = MOVE;
    const { before, last } = placeOf(over, e);
    clearLines(list);
    before?.classList.add(DROP_BEFORE);
    last?.classList.add(DROP_AFTER);
  });
  list.addEventListener('drop', e => {
    const over = dragged ? groupAt(e) : null;
    if (!dragged || !over) return;
    e.preventDefault();
    const { before } = placeOf(over, e);
    const id = dragged;
    done();
    moveGroup(id, before?.getAttribute(GROUP_ATTRIBUTE) ?? null);
  });
  // Off the list altogether: no line, as a drop there does nothing.
  list.addEventListener('dragleave', e => {
    if (dragged && !list.contains(/** @type {Node | null} */ (e.relatedTarget))) clearLines(list);
  });
}
