// @ts-check
// Keeps the plans' 5-hour and weekly limits fresh in the status bar (Settings › Terminal › Status bar › Keep limits
// up to date): while Termilly is in front and a terminal runs the agent, its limits are asked for once they're old.
// Codex's cost nothing (its app server says them); Claude's take a tiny Haiku prompt, so they're asked for at most every
// 15 minutes (Features/PlanRefresh.cs). That asks the account signed in on this PC: so Claude's are asked for only while
// a terminal runs Claude on it (on this PC, or a server signed in to the same account; plan.js).

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { state, runningAgent, on, EVENTS } from './store.js';
import { planLimits, localPlanLimits, refreshedByThisPc } from './plan.js';
import { MINUTE_MS, SECOND_MS, debounce } from './util.js';
import { agentKind } from './agentkinds.js';
import { limitsShown } from './statusbarrules.js';

/** How often the figures' age is looked at, and how soon after an agent starts in a terminal. */
const CHECK_MS = MINUTE_MS;
const SOON_MS = 2 * SECOND_MS;

/** When each agent's limits were last asked for. @type {Map<string, number>} */
const asked = new Map();

/** @param {string} kind */
const wanted = kind => {
  const a = state.settings.agents;
  const { usage } = agentKind(kind);
  return !!(limitsShown(state.settings) && a.integration && a.claudeLimits && a.refreshLimits && usage && a[usage.setting]);
};

/**
 * The agents running in some terminal now whose limits the refresh would show: in any terminal, or for one with limits by
 * account (Claude) in one on the account signed in on this PC.
 */
const agentsWaiting = () => new Set([...state.tabs.values()]
  .filter(t => !agentKind(runningAgent(t)).limits?.byAccount || refreshedByThisPc(t))
  .map(t => runningAgent(t)).filter(Boolean));

function check() {
  if (!document.hasFocus()) return;
  const now = Date.now();
  for (const kind of agentsWaiting()) {
    const limits = kind ? agentKind(kind).limits : null;
    if (!kind || !limits || !wanted(kind)) continue;
    const maxAge = limits.maxAgeMs;
    const came = (limits.byAccount ? localPlanLimits() : planLimits(kind))?.at ?? 0;
    if (now - came < maxAge || now - (asked.get(kind) ?? 0) < maxAge) continue;
    asked.set(kind, now);
    send(PAGE.limitsRefresh, { agent: kind });
  }
}

/** Whether an agent's limits may be asked for now: the settings allow it. @param {string} kind */
export const canRefresh = kind => !!agentKind(kind).limits && wanted(kind);

/** Asks for an agent's limits now, whatever their age (the Usage window's Refresh). @param {string} kind */
export function refreshLimits(kind) {
  if (!canRefresh(kind)) return;
  asked.set(kind, Date.now());
  send(PAGE.limitsRefresh, { agent: kind });
}

setInterval(check, CHECK_MS);
addEventListener('focus', check);
// An agent starting in a terminal (its program seen, or its first hook) shows its plan's limits right away.
on(EVENTS.tab, debounce(check, SOON_MS));
on(EVENTS.settings, debounce(check, SOON_MS));
