// @ts-check
// The agents' accounts and their usage limits, as the host reports them: the Claude plan's name ('claude auth status')
// and the 5-hour and weekly windows from Claude Code's status line, and Codex's from its session files. Claude's are
// each terminal's own, kept on the terminal; planchoice.js says which a terminal shows. EVENTS.planChanged says they
// moved.

import { HOST } from './protocol.js';
import { onHost } from './host.js';
import { state, emit, EVENTS } from './store.js';
import { AGENT_KIND } from './constants.js';
import { claudeLimitsFor, subscribedFor, isRemoteAgent, ownLimitsOf } from './planchoice.js';

export { isRemoteAgent };

/** The plan's usage windows: the 5-hour one and the weekly one. */
export const PLAN_WINDOW = Object.freeze({ fiveHour: 'fiveHour', sevenDay: 'sevenDay' });

/** @typedef {import('./planchoice.js').PlanWindow} PlanWindow */
/** @typedef {import('./planchoice.js').PlanLimits} PlanLimits */
/** @typedef {{ subscription: string | null, authMethod: string | null }} Plan */

/** The Claude limits the refresh read for the account signed in on this PC. @type {PlanLimits | null} */
let localLimits = null;
/** @type {PlanLimits | null} */
let codexLimits = null;
/** @type {Plan | null} */
let plan = null;

/** @param {{ fiveHour?: PlanWindow | null, sevenDay?: PlanWindow | null }} m */
const limitsOf = m => ({ fiveHour: m.fiveHour ?? null, sevenDay: m.sevenDay ?? null, at: Date.now() });

onHost(HOST.claudeLimits, m => {
  if (!m.id) {
    localLimits = limitsOf(m);
  } else {
    const tab = state.tabs.get(m.id);
    if (!tab) return;
    tab.planLimits = { ...limitsOf(m), session: m.session ?? null };
  }
  emit(EVENTS.planChanged);
});

onHost(HOST.codexLimits, m => {
  codexLimits = limitsOf(m);
  emit(EVENTS.planChanged);
});

onHost(HOST.claudePlan, m => {
  plan = { subscription: m.subscription ?? null, authMethod: m.authMethod ?? null };
  emit(EVENTS.planChanged);
});

/**
 * The plan limits a terminal shows ({ fiveHour, sevenDay }, and when they came: at), or null before any came: Codex's
 * account's; for Claude the terminal's own, else on this PC the account signed in here.
 * @param {string} kind the agent (AGENT_KIND)
 * @param {Tab | null} [tab]
 */
export const planLimits = (kind, tab) => (kind === AGENT_KIND.codex ? codexLimits : claudeLimitsFor(tab, localLimits));

/**
 * Whether the limits a terminal shows are its own Claude's (kept fresh by its replies), not the refresh's.
 * @param {Tab | null} [tab]
 */
export const ownLimits = tab => !!ownLimitsOf(tab);

/** The limits the refresh read for this PC's account, or null: what the refresh keeps fresh. */
export const localPlanLimits = () => localLimits;

/** Whether limits came for any agent or terminal (so the figures' age is worth redrawing). */
export const anyLimits = () => !!(localLimits || codexLimits || [...state.tabs.values()].some(t => t.planLimits));

/**
 * The plan of the account signed in on this PC ({ subscription, authMethod }), or null before Termilly asked; null
 * for a terminal whose Claude reports from elsewhere, which may be another account.
 * @param {Tab | null} [tab]
 */
export const currentPlan = tab => (isRemoteAgent(tab) ? null : plan);

/**
 * Whether a terminal's account is on a Pro or Max plan (its limits or the plan's name came): its costs are then
 * "API value". Without a terminal, this PC's account.
 * @param {Tab | null} [tab]
 */
export const isSubscription = tab => subscribedFor(tab, plan?.subscription, localLimits);
