// @ts-check
// The sidebars (the notification center, the Clipboard and the Files panel) always dock on the window's far right edge:
// a Notepad or To do docked on the right lands inside them, never between them and the edge (css/panels.css). On a side
// these two take the full height, and on the top or bottom the width between the sides.

import { DOCK_SIDE, edgeAt, isAcross } from './dom.js';

/** The CSS variables with the room the Notepad and To do take, on the workspace (dockRight). */
export const NOTEPAD_DOCK = '--notepad-dock';
export const TODO_DOCK = '--todo-dock';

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

/** A box on the page, by its edges. @typedef {{ left: number, right: number, top: number, bottom: number }} Box */

/**
 * The area a Notepad or To do docks in on `side`: inside the sidebars, and past the other one's room.
 * @param {Box} workspace the workspace's box
 * @param {string} side
 * @param {{ inside?: string, beside: string }} other the CSS variable of the other one's room: `inside` when it docks
 *   past that one on the same edge, `beside` for the sides' room one on the top or bottom ends at
 * @param {(cssVar: string) => number} roomOf a CSS variable's room in pixels, 0 when unset
 * @returns {Box}
 */
export function dockArea(workspace, side, { inside, beside }, roomOf) {
  const across = isAcross(side);
  const onSides = across ? beside : inside;
  const onEnds = across ? inside : undefined;
  return {
    left: workspace.left + roomPast(DOCK_SIDE.left, onSides, roomOf),
    top: workspace.top + roomPast(DOCK_SIDE.top, onEnds, roomOf),
    right: workspace.right - roomPast(DOCK_SIDE.right, onSides, roomOf),
    bottom: workspace.bottom - roomPast(DOCK_SIDE.bottom, onEnds, roomOf),
  };
}

/**
 * The edge a Notepad or To do dragged to (x, y) docks on: the terminals' area's edges, the right one inside the sidebars.
 * @param {Box} workspace the workspace's box
 * @param {number} x
 * @param {number} y
 * @param {number} band how near an edge counts
 * @param {(cssVar: string) => number} roomOf a CSS variable's room in pixels, 0 when unset
 * @returns {string | null}
 */
export function dockEdgeAt(workspace, x, y, band, roomOf) {
  const { left, top, bottom } = workspace;
  return edgeAt({ left, top, bottom, right: workspace.right - roomPast(DOCK_SIDE.right, undefined, roomOf) }, x, y, band);
}
