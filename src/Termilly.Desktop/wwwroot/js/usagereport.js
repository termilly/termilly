// @ts-check
// What this computer and its agents use, as the Usage window shows it (js/usagewindow.js): its accounts and their
// limits, its cost, its agent terminals' context, its team runs, and its own CPU and memory. A paired computer asks for
// the same (js/phonemanage.js), so each computer's report has one shape; one that came from elsewhere is read field by field.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, runningAgent, tabTitle, profileOf, isSsh } from './store.js';
import { knownAccounts, isSubscription } from './plan.js';
import { contextFigures, modelName, sessionKind } from './claudeusage.js';
import { costMode, ledgerTotals, ledgerDays } from './cost.js';
import { SETTING_VALUES, RUN_STATE } from './constants.js';
import { AGENTS, agentKind } from './agentkinds.js';
import { liveRuns } from './teamstate.js';

/** @typedef {import('./usagerules.js').AccountUse} AccountUse */
/** An agent's terminal: percent, tokens and size are null until its agent says them. */
/** @typedef {{ id: string, title: string, agent: string, model: string, where: string, percent: number | null, tokens: number, size: number }} AgentUse */
/** @typedef {{ name: string, agent: string, cost: number }} MemberUse */
/** @typedef {{ name: string, state: string, cost: number, tokens: number, members: MemberUse[] }} RunUse */
/** @typedef {{ day: string, usd: number }} DayCost */
/** days: oldest first; plan: on a plan, so the dollars are API value, not a bill. @typedef {{ today: number, week: number, plan: boolean, workspaces: Record<string, number>, days: DayCost[] }} CostUse */
/** @typedef {{ cpu: number, memoryUsed: number, memoryTotal: number }} ComputerUse */
/** cost: null when that computer doesn't show dollars. @typedef {{ accounts: AccountUse[], cost: CostUse | null, agents: AgentUse[], runs: RunUse[], computer: ComputerUse | null }} UsageReport */

/** How many days of cost the window shows at most. */
export const COST_DAYS = 30;
/** Runs in these states are over or put away: not running. @type {readonly string[]} */
const STILL = [RUN_STATE.closed, RUN_STATE.finished, RUN_STATE.done];

/** @returns {AccountUse[]} */
const accounts = () => knownAccounts().map(a => ({
  agent: a.agent, key: a.key, plan: a.plan, limits: state.settings.agents.claudeLimits ? a.limits : null,
  places: [...new Set([...(a.here ? [''] : []), ...a.tabs.map(t => profileOf(t)?.name ?? '')])],
}));

/** @returns {CostUse | null} */
function cost() {
  if (costMode() !== SETTING_VALUES.costDisplay.cost) return null;
  const { today, week, byWorkspace } = ledgerTotals();
  return { today, week, plan: isSubscription(null), workspaces: byWorkspace, days: ledgerDays(COST_DAYS) };
}

/** @param {Tab} tab @returns {AgentUse} */
function agentUse(tab) {
  const { model, context } = contextFigures(tab);
  return {
    id: tab.id, title: tabTitle(tab), agent: sessionKind(tab), model: model ? modelName(model) : '', where: isSsh(tab) ? `${profileOf(tab)?.name} · SSH` : '',
    percent: context?.size ? context.percent : null, tokens: context?.tokens ?? 0, size: context?.size ?? 0,
  };
}

/** A run's tokens: its members' sessions, in the terminals they have now. @param {string} runId */
const runTokens = runId => [...state.tabs.values()].filter(t => t.team?.run === runId).reduce((sum, t) => {
  const u = t.claude?.usage;
  return sum + (u ? u.input + u.cacheWrite + u.cacheRead + u.output : 0);
}, 0);

/** @returns {RunUse[]} */
const runs = () => liveRuns().filter(r => !STILL.includes(r.state)).map(r => ({
  name: r.name, state: r.state, cost: r.cost, tokens: runTokens(r.id),
  members: r.members.map(m => ({ name: m.name, agent: m.agent, cost: m.cost })),
}));

/** This computer's report but for its CPU and memory, which the host measures. @returns {UsageReport} */
export const reportHere = () => ({
  accounts: accounts(), cost: cost(), runs: runs(), computer: null,
  agents: [...state.tabs.values()].filter(t => !t.virtual && runningAgent(t)).map(agentUse),
});

/** The whole report, for a paired computer that asks. */
export async function wholeReport() {
  const measured = await request(PAGE.usageMeasure);
  return { ...reportHere(), computer: measured?.computer ?? null };
}

// ---- Another computer's ----

const text = (/** @type {any} */ v) => (typeof v === 'string' ? v : '');
/** An agent this Termilly doesn't know: a newer one's, or made up. */
const UNKNOWN_AGENT = 'unknown';
/** An agent Termilly knows, by its id, which picks its name and icon. */
const agent = (/** @type {any} */ v) => (typeof v === 'string' && Object.hasOwn(AGENTS, v) ? v : UNKNOWN_AGENT);
const number = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
const orNull = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : null);
/** @template T @param {any} v @param {(x: any) => T} read @returns {T[]} */
const list = (v, read) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object').map(read) : []);

/** @param {any} w */
const readWindow = w => (w && typeof w === 'object' ? { used: number(w.used), resetsAt: orNull(w.resetsAt) } : null);

/** @param {any} a @returns {AccountUse} */
const readAccount = a => ({
  agent: agent(a.agent), key: text(a.key), plan: text(a.plan) || null, places: Array.isArray(a.places) ? a.places.map(text) : [''],
  limits: a.limits ? { fiveHour: readWindow(a.limits.fiveHour), sevenDay: readWindow(a.limits.sevenDay), at: number(a.limits.at) } : null,
});

/** @param {any} c @returns {CostUse} */
const readCost = c => ({
  today: number(c.today), week: number(c.week), plan: c.plan === true, days: list(c.days, d => ({ day: text(d.day), usd: number(d.usd) })),
  workspaces: Object.fromEntries(Object.entries(c.workspaces ?? {}).map(([name, usd]) => [name, number(usd)])),
});

/** @param {any} c @returns {ComputerUse} */
export const readComputer = c => ({ cpu: number(c.cpu), memoryUsed: number(c.memoryUsed), memoryTotal: number(c.memoryTotal) });

/**
 * A paired computer's report, or null when it isn't one.
 * @param {string | null | undefined} json
 * @returns {UsageReport | null}
 */
export function readReport(json) {
  /** @type {any} */
  let r;
  try {
    r = JSON.parse(json ?? '');
  } catch {
    return null;
  }
  if (!r || typeof r !== 'object') return null;
  return {
    accounts: list(r.accounts, readAccount).filter(a => a.agent !== UNKNOWN_AGENT), cost: r.cost ? readCost(r.cost) : null, computer: r.computer ? readComputer(r.computer) : null,
    agents: list(r.agents, a => ({ id: text(a.id), title: text(a.title), agent: agent(a.agent), model: text(a.model), where: text(a.where), percent: orNull(a.percent), tokens: number(a.tokens), size: number(a.size) })),
    runs: list(r.runs, x => ({ name: text(x.name), state: text(x.state), cost: number(x.cost), tokens: number(x.tokens), members: list(x.members, m => ({ name: text(m.name), agent: agent(m.agent), cost: number(m.cost) })) })),
  };
}

/** The agent's product name. @param {string} kind */
export const agentName = kind => agentKind(kind).name;
