// The agent view picker a user clicks: the title bar's button, in every view (js/agentviewmenu.js).

/**
 * The picker in one pane, or the first one found.
 * @param {string} [pane] a selector for the pane
 */
export const viewSwitch = (pane = '') => `${pane} .view-btn:not([hidden])`.trim();
