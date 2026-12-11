// @ts-check
// "Allow everything" on a terminal: its agent runs every command without asking. The host's permission hook answers
// allow for Claude Code (AllowEverything.cs); where no hook asks (Codex, a Claude Code the hooks don't reach), the
// prompt on screen is answered Yes here, once. Questions, plan approvals and prompts wanting words still wait for the
// user. Saved with the terminal while it's open (store.js), off for new terminals. "Allow all from now on" on a prompt
// (js/allowallbutton.js) turns it on.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { on, emit, persist, EVENTS } from './store.js';
import { answerAgent, ANSWER } from './agentanswer.js';
import { allowsEverything, offersAllowAll, waitsOnPermission } from './allowallbutton.js';

export { allowsEverything };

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
  tab.allowEverything = on || undefined;
  tellHost(tab);
  emit(EVENTS.tab, tab);
  persist();
  answerWaiting(tab);
}

/**
 * "Allow all from now on" pressed: the terminal allows everything, which answers its prompt Yes now. No extra
 * question: the user picked it on the very prompt.
 * @param {Tab} tab
 */
export function allowAllFromNow(tab) {
  if (offersAllowAll(tab)) setAllowEverything(tab, true);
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
  if (!allowsEverything(tab) || !waitsOnPermission(agent)) return;
  if (answered.has(tab) && answered.get(tab) === agent?.askedAt) return;
  answered.set(tab, agent?.askedAt);
  answerAgent({ pane: tab.id, choice: ANSWER.approve }).catch((/** @type {Error} */ e) => {
    // The prompt went meanwhile (answered at the terminal, the agent gone): nothing left to answer.
    console.warn(`Allow everything: ${e.message}`);
  });
}

on(EVENTS.agent, answerWaiting);
on(EVENTS.allowAll, allowAllFromNow);
// A terminal restored with it on: the host forgot it with its last run, so it's told again once the shell starts.
on(EVENTS.terminalOpened, (/** @type {Tab} */ tab) => { if (allowsEverything(tab)) tellHost(tab); });
