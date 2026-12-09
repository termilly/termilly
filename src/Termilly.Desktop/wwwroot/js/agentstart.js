// @ts-check
// What an agent terminal shows while its agent starts or resumes (resuming.js runs the waiting): a cover over the
// terminal with the agent's badge in a turning ring, so the shell typing `claude` or `codex resume ...` isn't seen.
// After a while it says it's slow and offers the terminal. An agent that didn't start leaves a bar over the terminal.

import { on, isRemote, EVENTS } from './store.js';
import { agentKind, agentOfCommand } from './agentkinds.js';
import { badgeHtml, ICONS, escapeHtml, BADGE_SIZE } from './ui.js';

/** The cover over the terminal (resume.e2e.mjs looks for it), and the bar when the agent didn't start. */
export const COVER_CLASS = 'resume-overlay';
const DIDNT_START_CLASS = 'agent-didnt-start';
/** Still starting after this long: it says so, and offers the terminal. */
const SLOW_MS = 15_000;
/** The cover's button that shows the terminal. */
const SHOW = '[data-start="show"]';

/**
 * @typedef {{ kind: string, session: string | null, fresh?: boolean }} Waiting what resuming.js waits for (tab.resuming)
 */

/**
 * The agent a terminal's first command starts, when the terminal waits for it under a cover: one of this machine's
 * with a screen of its own, that isn't waited for already (a resume). Null for the rest, which start as before.
 * @param {Tab} tab
 * @returns {string | null}
 */
export function startingAgent(tab) {
  if (tab.resuming || tab.virtual || isRemote(tab)) return null;
  return agentOfCommand(tab.start?.command) ?? null;
}

/**
 * What the cover says, on the PC and the phone: Starting Claude Code, Resuming Codex.
 * @param {Waiting} waiting
 */
export const coverTitle = waiting => `${waiting.fresh ? 'Starting' : 'Resuming'} ${agentKind(waiting.kind).name}`;

/**
 * The cover's insides: the badge in its ring and the title, then how to see the terminal (Esc), or once it's slow,
 * that it is and a button for it.
 * @param {Waiting} waiting
 * @param {boolean} slow
 */
export function coverHtml(waiting, slow) {
  const badge = badgeHtml({ icon: agentKind(waiting.kind).icon }, `${BADGE_SIZE.large} start-badge`);
  const after = slow
    ? `<span class="start-slow">It's taking longer than usual.</span><button class="btn" data-start="show">Show terminal</button>`
    : '<span class="start-hint"><kbd>Esc</kbd> shows the terminal</span>';
  return `<span class="start-ring">${badge}</span><span class="start-title">${escapeHtml(coverTitle(waiting))}</span>${after}`;
}

/** The slow timers of the covers showing. @type {WeakMap<Tab, number>} */
const slowTimers = new WeakMap();

/**
 * Covers the terminal while resuming.js waits for its agent (once its view is there). show: what Esc does, for the
 * cover's own button.
 * @param {Tab} tab
 * @param {{ show: () => void }} actions
 */
export function drawCover(tab, { show }) {
  const body = tab.view?.body;
  const waiting = tab.resuming;
  if (!body || !waiting || body.querySelector(`.${COVER_CLASS}`)) return;
  const cover = document.createElement('div');
  cover.className = COVER_CLASS;
  cover.innerHTML = coverHtml(waiting, false);
  cover.addEventListener('mousedown', e => {
    if (/** @type {Element} */ (e.target).closest?.(SHOW)) return;
    // A click keeps the keyboard with the terminal, where Esc is heard.
    e.preventDefault();
    tab.view?.term?.focus();
  });
  cover.addEventListener('click', e => { if (/** @type {Element} */ (e.target).closest?.(SHOW)) show(); });
  body.append(cover);
  slowTimers.set(tab, window.setTimeout(() => { if (tab.resuming) cover.innerHTML = coverHtml(tab.resuming, true); }, SLOW_MS));
}

/** @param {Tab} tab */
export function removeCover(tab) {
  clearTimeout(slowTimers.get(tab));
  slowTimers.delete(tab);
  tab.view?.body?.querySelector(`.${COVER_CLASS}`)?.remove();
}

/**
 * The agent didn't start (its command ended at once, or wasn't found): the terminal shows what the shell said, with a
 * bar over its foot to try again. It goes when the next command starts, or the agent does.
 * @param {Tab} tab
 * @param {string} kind
 * @param {() => void} retry
 */
export function showDidntStart(tab, kind, retry) {
  const body = tab.view?.body;
  if (!body) return;
  body.querySelector(`.${DIDNT_START_CLASS}`)?.remove();
  const bar = document.createElement('div');
  bar.className = DIDNT_START_CLASS;
  bar.innerHTML = `${ICONS.warning}<span>${escapeHtml(agentKind(kind).name)} didn't start.</span><button class="btn">Try again</button>`;
  bar.querySelector('button')?.addEventListener('click', () => {
    bar.remove();
    retry();
  });
  body.append(bar);
}

/** @param {Tab} tab */
const dropDidntStart = tab => tab.view?.body?.querySelector(`.${DIDNT_START_CLASS}`)?.remove();
on(EVENTS.commandStarted, dropDidntStart);
on(EVENTS.agent, tab => { if (tab.agent) dropDidntStart(tab); });
// A terminal closed while its cover showed takes its timer with it.
on(EVENTS.tabClosed, removeCover);
