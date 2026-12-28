// @ts-check
// The Git window's split between a commit's files and the diff of the one picked: its line is dragged up and down, and
// the height stays for the next commit.

import { dragPointer, targetOf } from './dom.js';

/** The line, after the files (css/gitlook.css). */
const SPLIT = 'gw-split';
export const SPLIT_HTML = `<div class="${SPLIT}" title="Drag to resize"></div>`;
/** The CSS variable with the files' height, on the window. */
const HEIGHT_VAR = '--gw-files';
/** The least the files keep (two rows and a bit), and the diff. */
const FILES_MIN_PX = 60;
const DIFF_MIN_PX = 120;

/** @param {number} dragged how far under the files' top the pointer is @param {number} room from there to the bottom */
export const filesHeight = (dragged, room) => Math.max(FILES_MIN_PX, Math.min(dragged, room - DIFF_MIN_PX));

/**
 * Makes the splits drawn in `right` work.
 * @param {HTMLElement} box the window, which keeps the height
 * @param {HTMLElement} right
 */
export function wireSplit(box, right) {
  right.addEventListener('pointerdown', e => {
    const split = /** @type {HTMLElement | null} */ (targetOf(e).closest(`.${SPLIT}`));
    const files = split?.previousElementSibling;
    if (!split || !files) return;
    e.preventDefault();
    const { top } = files.getBoundingClientRect(), room = right.getBoundingClientRect().bottom - top;
    dragPointer(split, e, ev => box.style.setProperty(HEIGHT_VAR, `${filesHeight(ev.clientY - top, room)}px`));
  });
}
