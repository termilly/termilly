// The agent view picker a user clicks: its button, which the harness pins to the title bars, in every view (js/titlepins.js).

/** The view's button on a title bar. */
export const VIEW_PIN = '[data-pin="view"]';

/**
 * The picker in one pane, or the first one found.
 * @param {string} [pane] a selector for the pane
 */
export const viewSwitch = (pane = '') => `${pane} ${VIEW_PIN}`.trim();
