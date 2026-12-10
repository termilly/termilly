// The agent view picker a user clicks: the title bar's button while the agent's own screen shows, the chip under the
// message box while the Termilly view does and the agent's rows (the drawer) don't hide it (js/agentviewmenu.js).

/**
 * The picker that shows now, in one pane or the first one found.
 * @param {string} [pane] a selector for the pane
 */
export const viewSwitch = (pane = '') => `${pane} .view-btn:not([hidden]), ${pane} .compact-view:not([hidden]):not(.drawer) .cv-view`.trim();
