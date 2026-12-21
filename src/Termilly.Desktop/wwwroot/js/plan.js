// @ts-check
// The agents' accounts and their usage limits, as the host reports them: the Claude accounts (`claude auth status`:
// this PC's, and each server's or WSL's Claude's) with their 5-hour and weekly windows from Claude Code's status line
// and the refresh, and Codex's from its session files. Claude's are kept per account; planchoice.js says which
// account a terminal runs on. EVENTS.planChanged says they moved.

import { HOST } from './protocol.js';
import { onHost } from './host.js';
import { state, on, emit, EVENTS } from './store.js';
import { AGENT_KIND } from './constants.js';
import { agentKind } from './agentkinds.js';
import { accountKey, accountFromSession, accountState, keepLimits, moveAccount, claudeLimitsFor, subscribedFor, refreshedHere, isRemoteAgent, isOrgKey } from './planchoice.js';

export { isRemoteAgent };

/** The plan's usage windows: the 5-hour one and the weekly one. */
export const PLAN_WINDOW = Object.freeze({ fiveHour: 'fiveHour', sevenDay: 'sevenDay' });

/** @typedef {import('./planchoice.js').PlanWindow} PlanWindow */
/** @typedef {import('./planchoice.js').PlanLimits} PlanLimits */
/** @typedef {import('./planchoice.js').Account} Account */
/** @typedef {{ subscription: string | null, authMethod: string | null }} Plan */

/** What's known of each Claude account, by its key (planchoice.js accountKey). @type {Map<string, import('./planchoice.js').AccountState>} */
const accounts = new Map();
/** The account signed in on this PC, once `claude auth status` has said. @type {Account | null} */
let pc = null;
/** How this PC's Claude signs in ("claude.ai", "api_key"…). @type {string | null} */
let authMethod = null;
/** @type {PlanLimits | null} */
let codexLimits = null;
/** The last session each terminal's agent reported, kept after it ends (accountFromSession). @type {Map<string, string>} */
const lastSession = new Map();

/** @param {{ fiveHour?: PlanWindow | null, sevenDay?: PlanWindow | null }} m */
const limitsOf = m => ({ fiveHour: m.fiveHour ?? null, sevenDay: m.sevenDay ?? null, at: Date.now() });

onHost(HOST.claudeLimits, m => {
  // A terminal's Claude's (its status line), or with no terminal the refresh's: this PC's account.
  const tab = m.id ? state.tabs.get(m.id) : null;
  if (m.id && !tab) return;
  keepLimits(accounts, accountKey(tab, pc), limitsOf(m));
  emit(EVENTS.planChanged);
});

onHost(HOST.codexLimits, m => {
  codexLimits = limitsOf(m);
  emit(EVENTS.planChanged);
});

// This PC's account.
onHost(HOST.claudePlan, m => {
  const before = accountKey(null, pc);
  pc = { org: m.org ?? null, billing: m.billing ?? null, plan: m.subscription ?? null };
  authMethod = m.authMethod ?? null;
  // What came before the organization was known was its; another account signed in since keeps nothing of the last.
  if (!isOrgKey(before)) moveAccount(accounts, before, accountKey(null, pc));
  const a = accountState(accounts, accountKey(null, pc));
  a.plan = pc.plan ?? null;
  a.billing = pc.billing ?? null;
  emit(EVENTS.planChanged);
});

onHost(HOST.agent, m => {
  if (m.session) lastSession.set(m.id, m.session);
});
on(EVENTS.tabClosed, tab => { if (tab) lastSession.delete(tab.id); });

// The account a server's or WSL's Claude in a terminal runs on, once its session starts.
onHost(HOST.claudeAccount, m => {
  const tab = state.tabs.get(m.id);
  if (!tab || !accountFromSession(lastSession.get(tab.id), m.session)) return;
  const before = accountKey(tab, pc);
  tab.account = { org: m.org ?? null, billing: m.billing ?? null, plan: m.plan ?? null, machine: m.machine ?? null };
  const now = accountKey(tab, pc);
  // Only a terminal's own limits follow it: a machine's may be another account's.
  if (before.startsWith('tab:')) moveAccount(accounts, before, now);
  const a = accountState(accounts, now);
  if (m.plan) a.plan = m.plan;
  if (m.billing) a.billing = m.billing;
  emit(EVENTS.planChanged);
});

/** Where each agent's limits are. @type {Readonly<Record<string, (tab?: Tab | null) => PlanLimits | null>>} */
const LIMITS_OF = Object.freeze({ [AGENT_KIND.claude]: tab => claudeLimitsFor(tab, accounts, pc), [AGENT_KIND.codex]: () => codexLimits });

/**
 * The plan limits a terminal shows ({ fiveHour, sevenDay }, and when they came: at), or null before any came: Codex's
 * account's; for Claude its account's (planchoice.js).
 * @param {string} kind the agent (AGENT_KIND)
 * @param {Tab | null} [tab]
 */
export const planLimits = (kind, tab) => LIMITS_OF[kind]?.(tab) ?? null;

/**
 * Whether the refresh keeps a terminal's Claude limits fresh: it runs on the account signed in on this PC.
 * @param {Tab | null} [tab]
 */
export const refreshedByThisPc = tab => refreshedHere(tab, pc);

/** The limits of the account signed in on this PC, or null: what the refresh keeps fresh. */
export const localPlanLimits = () => claudeLimitsFor(null, accounts, pc);

/** An account that's known: its agent, whether it's the one signed in on this PC, and the server or WSL terminals on it. @typedef {{ agent: string, key: string, here: boolean, tabs: Tab[], plan: string | null, limits: PlanLimits | null }} KnownAccount */

/**
 * Every account something is known of: the Claude ones, then Codex's.
 * @returns {KnownAccount[]}
 */
export function knownAccounts() {
  const here = accountKey(null, pc);
  const remote = [...state.tabs.values()].filter(t => isRemoteAgent(t) && agentKind(t.agent?.kind ?? AGENT_KIND.claude).limits?.byAccount);
  const claude = [...accounts].filter(([, a]) => a.plan || a.limits)
    .map(([key, a]) => ({ agent: AGENT_KIND.claude, key, here: key === here, tabs: remote.filter(t => accountKey(t, pc) === key), plan: a.plan, limits: a.limits }))
    .filter(a => a.here || a.tabs.length);
  return codexLimits ? [...claude, { agent: AGENT_KIND.codex, key: AGENT_KIND.codex, here: true, tabs: [], plan: null, limits: codexLimits }] : claude;
}

/** Whether limits came for any agent or account (so the figures' age is worth redrawing). */
export const anyLimits = () => !!(codexLimits || [...accounts.values()].some(a => a.limits));

/**
 * The plan of the account a terminal runs on ({ subscription, authMethod }), or null while it isn't known. Without a
 * terminal, this PC's.
 * @param {Tab | null} [tab]
 * @returns {Plan | null}
 */
export function currentPlan(tab) {
  const key = accountKey(tab, pc);
  const a = accounts.get(key);
  if (!a?.plan) return null;
  return { subscription: a.plan, authMethod: key === accountKey(null, pc) ? authMethod : null };
}

/**
 * Whether a terminal's account is on a Pro or Max plan (its limits or the plan's name came, and it doesn't pay per
 * prompt): its costs are then "API value". Without a terminal, this PC's account.
 * @param {Tab | null} [tab]
 */
export const isSubscription = tab => subscribedFor(tab, accounts, pc);
