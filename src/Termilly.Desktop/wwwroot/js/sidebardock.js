// @ts-check
// The sidebars (the notification center, the Clipboard and the Files panel) always dock on the window's far right edge:
// a Notepad or To do docked on the right lands inside them, never between them and the edge (css/panels.css).

import { DOCK_SIDE } from './dom.js';

/** The CSS variable each sidebar's room is in, on the workspace (dockRight), from the edge in. */
export const SIDEBAR_DOCK = Object.freeze({ inbox: '--inbox-dock', clips: '--clips-dock', files: '--files-dock' });

/**
 * The room on `edge` that a Notepad or To do docks past: the panel it docks inside of, and on the right the sidebars.
 * @param {string | undefined} edge the edge, or none for the right
 * @param {string | undefined} inside the CSS variable of the panel it docks inside of
 * @param {(cssVar: string) => number} roomOf a CSS variable's room in pixels, 0 when unset
 */
export function roomPast(edge, inside, roomOf) {
  const onRight = !edge || edge === DOCK_SIDE.right;
  const own = inside ? roomOf(onRight ? inside : `${inside}-${edge}`) : 0;
  return onRight ? own + Object.values(SIDEBAR_DOCK).reduce((sum, cssVar) => sum + roomOf(cssVar), 0) : own;
}
