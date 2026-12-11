// @ts-check
// "Allow everything" on a terminal: its agent runs every command without asking. The host's permission hook answers
// allow for Claude Code (AllowEverything.cs); where no hook asks (Codex, a Claude Code the hooks don't reach), the
// prompt on screen is answered Yes here, once. Questions, plan approvals and prompts wanting words still wait for the
// user. Saved with the terminal while it's open (store.js), off for new terminals.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { on, emit, persist, EVENTS } from './store.js';
import { CLAUDE_TOOL } from './constants.js';
import { asksPermission } from './inboxanswered.js';
import { answerAgent, ANSWER } from './agentanswer.js';

/** Tools whose prompt is a choice for the user, not a permission: allowing everything never answers them. */
const NOT_PERMISSIONS = new Set(/** @type {string[]} */ ([CLAUDE_TOOL.askUserQuestion, CLAUDE_TOOL.exitPlanMode]));

/** Each terminal's prompt answered last (when it began asking): a prompt reported again isn't answered twice. */
/** @type {WeakMap<Tab, number | null | undefined>} */
const answered = new WeakMap();

/**
 * Whether the terminal's agent runs every command without asking.
 * @param {Tab} tab
 */
export const allowsEverything = tab => tab.allowEverything === true;

/**
 * Turns "Allow everything" on or off for a terminal: saved, redrawn, and the host told. Turned on, the prompt waiting
 * now is answered.
 * @param {Tab} tab
 * @param {boolean} on
 */
export function setAllowEverything(tab, on) {
  tab.allowEverything = on || undefined;
  tellHost(tab);
  emit(EVENTS.tab, tab);
  persist();
  answerWaiting(tab);
}

/** @param {Tab} tab */
const tellHost = tab => send(PAGE.agentAllowEverything, { id: tab.id, on: allowsEverything(tab) });

/**
 * Answers Yes to the permission prompt the terminal's agent waits on, when it allows everything and hasn't had this
 * prompt answered yet.
 * @param {Tab} tab
 */
function answerWaiting(tab) {
  const agent = tab.agent;
  if (!allowsEverything(tab) || !asksPermission(agent) || NOT_PERMISSIONS.has(agent?.tool ?? '')) return;
  if (answered.has(tab) && answered.get(tab) === agent?.askedAt) return;
  answered.set(tab, agent?.askedAt);
  answerAgent({ pane: tab.id, choice: ANSWER.approve }).catch((/** @type {Error} */ e) => {
    // The prompt went meanwhile (answered at the terminal, the agent gone): nothing left to answer.
    console.warn(`Allow everything: ${e.message}`);
  });
}

on(EVENTS.agent, answerWaiting);
// A terminal restored with it on: the host forgot it with its last run, so it's told again once the shell starts.
on(EVENTS.terminalOpened, (/** @type {Tab} */ tab) => { if (allowsEverything(tab)) tellHost(tab); });
