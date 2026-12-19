// @ts-check
// Approvals an agent asks with no hook to say so: Codex 0.177's code mode runs commands from its exec tool and asks for
// one with no PermissionRequest, and GitHub Copilot asks so for a path outside its folders. Read off the terminal's screen and reported to the host as that hook would be
// (ScreenApprovals.cs), so the Chat card, the notification center and "Allow everything" follow it; once it's gone,
// answered, the agent is reported working again. An agent whose hook did report the approval is left to it.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { on, runningAgent, EVENTS } from './store.js';
import { AGENT_STATE, AGENT_KIND } from './constants.js';
import { agentKind } from './agentkinds.js';
import { screenRows } from './compactdrawer.js';
import { codexApproval, copilotMenu } from './compactcard.js';
import { asksYes, dialogId } from './copilotdialog.js';

/** The screen is read at most this often while the agent works. */
const READ_DELAY_MS = 150;

/** What to tell the host; forget: tell it nothing, the agent's own hooks said the wait is over (its turn ended, Esc). */
export const SCREEN_REPORT = Object.freeze({ asking: 'asking', gone: 'gone', forget: 'forget' });

/** The states in which an approval reported gone means the agent works on, and in which the screen is read. */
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

/**
 * How each agent that asks on its screen is read: what its approval says all through, which tells it from the next,
 * and the command it would run where it shows one whole. Null when its screen shows none.
 * @type {Readonly<Record<string, (rows: string[]) => { shows: string, command: string | null } | null>>}
 */
const READERS = Object.freeze({
  [AGENT_KIND.codex]: rows => {
    const found = codexApproval(rows);
    return found ? { shows: found.menu.whole ?? found.menu.title, command: found.command } : null;
  },
  [AGENT_KIND.copilot]: rows => {
    const menu = copilotMenu(rows);
    return menu && asksYes(menu) ? { shows: dialogId(menu), command: null } : null;
  },
});

/** The approval each terminal was last reported asking, by what it says. */
/** @type {WeakMap<Tab, string>} */
const reportedOf = new WeakMap();
/** The approval each terminal showed while its agent's own hook said it asks. */
/** @type {WeakMap<Tab, string>} */
const hookAskedOf = new WeakMap();
/** @type {WeakMap<Tab, ReturnType<typeof setTimeout>>} */
const timers = new WeakMap();

/**
 * Whether the page reads the terminal's screen for approvals: an agent that asks with no hook, on this PC (a server's
 * reports come through its own terminal, js/remotehost.js).
 * @param {Tab} tab
 */
const readsScreen = tab => !tab.replaying && !tab.agent?.remote && agentKind(runningAgent(tab)).asksOnScreen;

/**
 * Whether what the screen shows is the hook's to report: the approval that showed while the agent's own hook said it
 * asks, also once it's answered here (the page says working at once) and still shows, as while its dialog is paged or
 * its pointer moved. Another one in its place, or none, ends that.
 * @param {Tab} tab
 * @param {string | null} shows
 */
function leftToHook(tab, shows) {
  if (reportedOf.has(tab)) return false;
  if (shows !== null && tab.agent?.state === AGENT_STATE.needsInput) hookAskedOf.set(tab, shows);
  else if (hookAskedOf.get(tab) !== shows) hookAskedOf.delete(tab);
  return hookAskedOf.has(tab);
}

/** @param {Tab} tab */
function readScreen(tab) {
  timers.delete(tab);
  const term = tab.view?.term;
  const agent = runningAgent(tab);
  if (!term || !agent || !readsScreen(tab)) return;
  const approval = READERS[agent]?.(screenRows(term)) ?? null;
  const shows = approval?.shows ?? null;
  if (leftToHook(tab, shows)) return;
  const report = screenReport({ state: tab.agent?.state, shows, reported: reportedOf.get(tab) ?? null });
  if (!report) return;
  const asking = report === SCREEN_REPORT.asking;
  if (asking) reportedOf.set(tab, /** @type {string} */ (shows));
  else reportedOf.delete(tab);
  if (report === SCREEN_REPORT.forget) return;
  send(PAGE.agentScreenAsked, { id: tab.id, agent, session: tab.agent?.session ?? null, command: asking ? approval?.command ?? null : null, asking });
}

/**
 * The screen changed: read soon, while the agent works or asks, or an approval this reported may still show.
 * @param {Tab} tab
 */
function screenChanged(tab) {
  if (timers.has(tab) || !readsScreen(tab)) return;
  if (WAITING_OR_WORKING.has(tab.agent?.state ?? '') || reportedOf.has(tab)) schedule(tab);
}

/** @param {Tab} tab */
const schedule = tab => timers.set(tab, setTimeout(() => readScreen(tab), READ_DELAY_MS));

// The host's word changes what's news: another approval in the place of one reported gone is asked once it says working.
on(EVENTS.agent, screenChanged);
on(EVENTS.terminalOpened, (/** @type {Tab} */ tab) => tab.view?.term?.onWriteParsed(() => screenChanged(tab)));


