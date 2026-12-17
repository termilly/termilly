// @ts-check
// "Allow all from now on" on a terminal's permission prompt: its Chat view card (compact.js) and its row in the
// notification center (inboxrows.js). Pressed, it emits EVENTS.allowAll and js/alloweverything.js turns the terminal's
// flag on, which answers the prompt Yes now. Kept apart from that module, which answers prompts, so the card's module
// doesn't import what imports it.

import { CLAUDE_TOOL, COPILOT_TOOL } from './constants.js';
import { asksPermission } from './inboxanswered.js';
import { ICONS } from './ui.js';

/** The button beside Allow on a terminal's permission prompt. */
export const ALLOW_ALL_LABEL = 'Allow all from now on';

/** The class of every "Allow all from now on" button: its open lock, drawn at the 16 pixels it's made for. */
export const ALLOW_ALL_CLASS = 'allow-all-btn';

/** What the header's mark says, and the open lock's tooltip on a terminal's or a team run's sidebar row. */
export const MARK_TEXT = 'Allows everything';

/** The open lock on a sidebar row (a terminal's, js/allowmark.js; a team run's, js/teamrows.js), and its class. */
export const LOCK_CLASS = 'allow-lock';
export const ALLOW_LOCK_HTML = `<span class="${LOCK_CLASS}" title="${MARK_TEXT}">${ICONS.unlock}</span>`;

/** Tools whose prompt is a choice for the user, not a permission: allowing everything never answers them. */
export const NOT_PERMISSIONS = new Set(/** @type {string[]} */ ([CLAUDE_TOOL.askUserQuestion, CLAUDE_TOOL.exitPlanMode, COPILOT_TOOL.askUser]));

/**
 * Whether the terminal's agent runs every command without asking.
 * @param {Tab} tab
 */
export const allowsEverything = tab => tab.allowEverything === true;

/**
 * Whether the agent waits on a permission prompt "Allow everything" answers: not a question, nor a plan.
 * @param {AgentInfo | null | undefined} agent
 */
export const waitsOnPermission = agent => asksPermission(agent) && !NOT_PERMISSIONS.has(agent?.tool ?? '');

/**
 * Whether the terminal's prompt gets "Allow all from now on": a permission prompt of a terminal not yet allowing
 * everything. A team member's prompt keeps Allow and Deny: the run decides for it.
 * @param {Tab} tab
 */
export const offersAllowAll = tab => !allowsEverything(tab) && !tab.team && waitsOnPermission(tab.agent);

/**
 * The "Allow all from now on" button, with the open lock.
 * @param {string} classes its classes besides ALLOW_ALL_CLASS
 * @param {string} [attributes] its data attributes
 */
export const allowAllHtml = (classes, attributes = '') => `<button class="${classes} ${ALLOW_ALL_CLASS}"${attributes ? ` ${attributes}` : ''}>`
  + `${ICONS.unlock}${ALLOW_ALL_LABEL}</button>`;
