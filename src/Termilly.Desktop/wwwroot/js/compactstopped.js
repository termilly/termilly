// @ts-check
// The Chat view's note that the agent stopped with an error, and why (the reason it gave, or the one read off its
// screen: agenterror.js), at the feed's end until it works again. What to do about it is in the terminal.

import { AGENT_STATE } from './constants.js';
import { escapeHtml } from './ui.js';
import { chatAgent } from './chatreport.js';
import { OPEN_TERMINAL } from './compactlines.js';

/**
 * The note, or '' while the agent hasn't stopped with an error.
 * @param {{ agent?: { state: string, reason?: string | null, message?: string | null } | null }} tab
 * @param {string} name the agent's short name, escaped
 */
export function stoppedHtml(tab, name) {
  const agent = chatAgent(/** @type {Tab} */ (tab));
  if (agent?.state !== AGENT_STATE.error) return '';
  const reason = (agent.reason || agent.message || '').trim();
  const why = reason ? `: ${escapeHtml(reason)}` : ' with an error';
  return `<div class="cv-stopped">${name} stopped${why}. <button class="link-btn ${OPEN_TERMINAL.slice(1)}">Open terminal</button></div>`;
}
