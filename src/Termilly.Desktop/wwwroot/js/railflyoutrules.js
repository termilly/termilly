// @ts-check
// Where the icon rail's flyout goes (js/railflyout.js): its top level with its workspace's tile, on the sidebar's own edge.

/** The room kept to the window's top and bottom (px). */
const MARGIN = 8;

/**
 * @typedef {{ left: number, top: number, bottom: number }} Edges
 * @typedef {object} FlyoutPlace
 * @property {number} top
 * @property {boolean} level whether its top is the tile's, so the two make one corner
 * @property {boolean} joined whether the tile is in sight to be joined to
 * @property {number} tabTop where the tile is down its side
 * @property {number} tabWidth from the tile's left to the flyout
 */

/**
 * @param {{ tile: Edges, rail: Edges, edge: number, height: number, windowHeight: number }} on the tile, the list it scrolls in, the
 *   sidebar's edge, the flyout's height and the window's
 * @returns {FlyoutPlace}
 */
export function placeFlyout({ tile, rail, edge, height, windowHeight }) {
  const top = Math.max(MARGIN, Math.min(tile.top, windowHeight - height - MARGIN));
  const joined = tile.top >= rail.top && tile.bottom <= rail.bottom;
  return { top, level: joined && top === tile.top, joined, tabTop: tile.top - top, tabWidth: edge - tile.left };
}

/**
 * The workspace a pinned flyout shows: the one it was pinned on, until the user goes to another or closes it.
 * @param {{ pinned: string, before: string | null, active: string | null, exists: (id: string) => boolean }} on
 */
export const pinnedOn = ({ pinned, before, active, exists }) => (active && (active !== before || !exists(pinned)) ? active : pinned);
