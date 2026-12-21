// @ts-check
// The order terminals held back at start (terminals.js openHeld) open in. The shown workspace's open all together: they
// are what the user looks at, and their agents are already running behind the start-up cover. The others open one after
// another, so a start with many terminals doesn't write all their saved output at once and keep the window from showing.

/** @typedef {{ together: Tab[], inTurn: Tab[] }} OpeningTurns */

/**
 * @param {Tab[]} tabs the terminals still held back
 * @param {string | null} shownId the workspace on screen
 * @returns {OpeningTurns}
 */
export function openingTurns(tabs, shownId) {
  const shown = /** @param {Tab} tab */ tab => shownId !== null && tab.wsId === shownId;
  return { together: tabs.filter(shown), inTurn: tabs.filter(tab => !shown(tab)) };
}

/**
 * EarlyAgents launches shells in snapshot order. Give the focused terminal first use of the CPU,
 * then its workspace, preserving the relative order of the rest.
 * @param {Tab[]} tabs
 * @param {string | null} shownId
 * @param {string | null | undefined} focusId
 */
export function snapshotOrder(tabs, shownId, focusId) {
  const { together, inTurn } = openingTurns(tabs, shownId);
  const focused = together.findIndex(tab => tab.id === focusId);
  if (focused > 0) together.unshift(...together.splice(focused, 1));
  return together.concat(inTurn);
}
