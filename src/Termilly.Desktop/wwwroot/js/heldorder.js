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
