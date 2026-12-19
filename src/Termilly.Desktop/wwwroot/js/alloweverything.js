// @ts-check
// "Allow everything" on a terminal: its agent runs every command without asking. The host's permission hook answers
// allow for Claude Code (AllowEverything.cs); where no hook asks (Codex, a Claude Code the hooks don't reach), the
// prompt on screen is answered Yes here, once. Questions, plan approvals and prompts wanting words still wait for the
// user. Saved with the terminal while it's open (store.js), off for new terminals. "Allow all from now on" on a prompt
// (js/allowallbutton.js) turns it on. A team member's terminal allows everything while its run does (the Reviewer
// never): it follows the run's flag rather than keeping one of its own.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, on, emit, persist, EVENTS } from './store.js';
import { answerAgent, ANSWER } from './agentanswer.js';
import { allowsEverything as ownFlag, offersAllowAll, waitsOnPermission } from './allowallbutton.js';
import { memberAllowsEverything, teamAction } from './teamstate.js';
import { TEAM_ACTION } from './constants.js';
import { allowRunFromMember } from './teamallow.js';
import { showToast, TOAST } from './toasts.js';
import { asksToReport } from './worktreereviewrules.js';

/**
 * Whether the terminal's agent runs every command without asking: its own flag, or its team run's.
 * @param {Tab} tab
 */
export const allowsEverything = tab => ownFlag(tab) || memberAllowsEverything(tab.team);

/** Each terminal's prompt answered last (when it began asking): a prompt reported again isn't answered twice. */
/** @type {WeakMap<Tab, number | null | undefined>} */
const answered = new WeakMap();

/**
 * Turns "Allow everything" on or off for a terminal: saved, redrawn, and the host told. Turned on, the prompt waiting
 * now is answered.
 * @param {Tab} tab
 * @param {boolean} on
 */
export function setAllowEverything(tab, on) {
  // A member follows its run: turning it off there turns the run's off. On goes through the run bar, which asks once.
  if (tab.team) {
    if (!on && memberAllowsEverything(tab.team)) {
      teamAction(tab.team.run, TEAM_ACTION.noAllowEverything).catch((/** @type {Error} */ e) => console.warn(`Allow everything: ${e.message}`));
    }
    return;
  }
  tab.allowEverything = on || undefined;
  tellHost(tab);
  emit(EVENTS.tab, tab);
  persist();
  answerWaiting(tab);
}

/**
 * "Allow all from now on" pressed: the terminal allows everything, which answers its prompt Yes now. No extra
 * question: the user picked it on the very prompt. A team member's turns on its whole run, which asks once, as the run
 * bar does.
 * @param {Tab} tab
 */
export function allowAllFromNow(tab) {
  if (tab.team) allowRunFromMember(tab).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
  else if (offersAllowAll(tab)) setAllowEverything(tab, true);
}

/** @param {Tab} tab */
const tellHost = tab => send(PAGE.agentAllowEverything, { id: tab.id, on: allowsEverything(tab) });

/**
 * Whether a prompt is a done card's reviewer asking to report (js/worktreereview.js): nobody watches its terminal, and
 * Claude Code in plan mode asks before any MCP tool. Its other prompts wait for the user.
 * @param {Tab} tab
 */
const reviewerReports = tab => !!tab.worker?.toCard && asksToReport(tab.agent?.tool);

/**
 * Answers Yes to the permission prompt the terminal's agent waits on, when it allows everything (or it's a reviewer's
 * report) and hasn't had this prompt answered yet.
 * @param {Tab} tab
 */
function answerWaiting(tab) {
  const agent = tab.agent;
  if (!(allowsEverything(tab) || reviewerReports(tab)) || !waitsOnPermission(agent)) return;
  if (answered.has(tab) && answered.get(tab) === agent?.askedAt) return;
  answered.set(tab, agent?.askedAt);
  answerAgent({ pane: tab.id, choice: ANSWER.approve }).catch((/** @type {Error} */ e) => {
    // The prompt went meanwhile (answered at the terminal, the agent gone): nothing left to answer.
    console.warn(`Allow everything: ${e.message}`);
  });
}

/** What the host was last told of each member's terminal: a run changes often, and the host hears only of a turn. */
/** @type {WeakMap<Tab, boolean>} */
const memberTold = new WeakMap();

/** A run changed: its members' terminals that now allow everything, or no longer do, are redrawn and the host told. */
function followRuns() {
  for (const tab of state.tabs.values()) {
    if (!tab.team) continue;
    const now = allowsEverything(tab);
    if ((memberTold.get(tab) ?? false) === now) continue;
    memberTold.set(tab, now);
    tellHost(tab);
    emit(EVENTS.tab, tab);
    answerWaiting(tab);
  }
}

on(EVENTS.agent, answerWaiting);
on(EVENTS.teams, followRuns);
on(EVENTS.allowAll, allowAllFromNow);
// A terminal restored with it on: the host forgot it with its last run, so it's told again once the shell starts.
on(EVENTS.terminalOpened, (/** @type {Tab} */ tab) => { if (allowsEverything(tab)) tellHost(tab); });
