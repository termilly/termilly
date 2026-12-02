// @ts-check
// The notification center's tabs (js/inboxpanel.js): what terminals and agents said, and what agent teams need
// (js/teaminbox.js). The Teams tab is there only while a run is live: with none, the tabs go and Terminals shows.

/** The notification center's tabs. */
export const INBOX_TAB = Object.freeze({ terminals: 'terminals', teams: 'teams' });

/**
 * Whether the tabs are shown: only while a team run is live, as Terminals alone needs no tab.
 * @param {number} liveRuns how many team runs are not done
 */
export const tabsShown = liveRuns => liveRuns > 0;

/**
 * The tab the panel shows: the one picked, but Terminals while no team run is live.
 * @param {string | undefined} picked the tab saved in the panel's state
 * @param {number} liveRuns how many team runs are not done
 */
export const shownTab = (picked, liveRuns) => (tabsShown(liveRuns) && picked === INBOX_TAB.teams ? INBOX_TAB.teams : INBOX_TAB.terminals);
