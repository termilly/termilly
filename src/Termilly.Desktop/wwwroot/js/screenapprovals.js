// @ts-check
// Approvals an agent asks with no hook to say so: Codex 0.177's code mode runs commands from its exec tool and asks for
// one with no PermissionRequest. Read off the terminal's screen and reported to the host as that hook would be
// (ScreenApprovals.cs), so the Chat card, the notification center and "Allow everything" follow it; once it's gone,
// answered, the agent is reported working again. An agent whose hook did report the approval is left to it.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { on, runningAgent, EVENTS } from './store.js';
import { AGENT_STATE } from './constants.js';
import { agentKind } from './agentkinds.js';
import { screenRows } from './compactdrawer.js';
import { codexApproval } from './compactcard.js';

/** The screen is read at most this often while the agent works. */
const READ_DELAY_MS = 150;

/** What to tell the host; forget: tell it nothing, the agent's own hooks said the wait is over (its turn ended, Esc). */
export const SCREEN_REPORT = Object.freeze({ asking: 'asking', gone: 'gone', forget: 'forget' });

/** The states in which an approval reported gone means the agent works on. */
const WAITING_OR_WORKING = new Set(/** @type {string[]} */ ([AGENT_STATE.needsInput, AGENT_STATE.working]));

/**
 * What the screen says now, against what the host was told: an approval that showed up while the agent reported
 * working is asked; one this reported stays asked while it shows, even once answered here (the state is working
 * then, till the agent draws again), so it's never asked twice; once it's gone, or another took its place, it's gone.
 * Null when nothing is news.
 * @param {{ state: string | undefined, shows: string | null, reported: string | null }} now shows: the approval on the
 *   screen (what it says all through), reported: the one this reported asked
 * @returns {string | null} a SCREEN_REPORT
 */
export function screenReport({ state, shows, reported }) {
  if (reported !== null) {
    if (shows === reported) return null;
    return WAITING_OR_WORKING.has(state ?? '') ? SCREEN_REPORT.gone : SCREEN_REPORT.forget;
  }
  return shows !== null && state === AGENT_STATE.working ? SCREEN_REPORT.asking : null;
}

/** The approval each terminal was last reported asking, by what it says. */
/** @type {WeakMap<Tab, string>} */
const reportedOf = new WeakMap();
/** @type {WeakMap<Tab, ReturnType<typeof setTimeout>>} */
const timers = new WeakMap();

/**
 * Whether the page reads the terminal's screen for approvals: an agent that asks with no hook, on this PC (a server's
 * reports come through its own terminal, js/remotehost.js).
 * @param {Tab} tab
 */
const readsScreen = tab => !tab.replaying && !tab.agent?.remote && agentKind(runningAgent(tab)).asksOnScreen;

/** @param {Tab} tab */
function readScreen(tab) {
  timers.delete(tab);
  const term = tab.view?.term;
  const agent = runningAgent(tab);
  if (!term || !agent || !readsScreen(tab)) return;
  const approval = codexApproval(screenRows(term));
  const shows = approval ? approval.menu.whole ?? approval.menu.title : null;
  const report = screenReport({ state: tab.agent?.state, shows, reported: reportedOf.get(tab) ?? null });
  if (!report) return;
  const asking = report === SCREEN_REPORT.asking;
  if (asking) reportedOf.set(tab, /** @type {string} */ (shows));
  else reportedOf.delete(tab);
  if (report === SCREEN_REPORT.forget) return;
  send(PAGE.agentScreenAsked, { id: tab.id, agent, session: tab.agent?.session ?? null, command: asking ? approval?.command ?? null : null, asking });
}

/**
 * The screen changed: read soon, while the agent works or an approval this reported may still show.
 * @param {Tab} tab
 */
function screenChanged(tab) {
  if (timers.has(tab) || !readsScreen(tab)) return;
  if (tab.agent?.state === AGENT_STATE.working || reportedOf.has(tab)) schedule(tab);
}

/** @param {Tab} tab */
const schedule = tab => timers.set(tab, setTimeout(() => readScreen(tab), READ_DELAY_MS));

// The host's word changes what's news: another approval in the place of one reported gone is asked once it says working.
on(EVENTS.agent, screenChanged);
on(EVENTS.terminalOpened, (/** @type {Tab} */ tab) => tab.view?.term?.onWriteParsed(() => screenChanged(tab)));


