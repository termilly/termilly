// @ts-check
// Which Claude account a terminal runs on, and so which plan limits it shows and whether its costs are "API value"
// (plan.js keeps the figures). One person may use several accounts, on other machines or switching when one runs out,
// and Claude Code's status line doesn't say which: so limits are kept per account, and every terminal on one shows
// them, whichever of them reported last. A terminal on this PC runs on the account signed in here (`claude auth
// status`, which the refresh also asks); a server's or WSL's Claude says its own once its session starts
// (shell/remote/termilly-hook.sh). An account is its organization's id; when that can't be told, terminals on one
// machine share (this PC, one SSH host, one WSL distribution), and a server terminal that said nothing yet keeps its own.

/** @typedef {{ used: number, resetsAt: number | null }} PlanWindow */
/** @typedef {{ fiveHour: PlanWindow | null, sevenDay: PlanWindow | null, at: number }} PlanLimits */
/**
 * An account as `claude auth status` tells it. org: its organization's id; billing: 'plan' (limits) or 'api' (pays per
 * prompt); plan: its name ("max"); machine: where a server's Claude runs ("user@host", a WSL distribution after a slash).
 * @typedef {{ org?: string | null, billing?: string | null, plan?: string | null, machine?: string | null }} Account
 */
/**
 * What's known of one account: its limits and when they came, its plan's name and how it pays.
 * @typedef {{ limits: PlanLimits | null, plan: string | null, billing: string | null }} AccountState
 */

/** How an account pays (ClaudeAccount.Billings). */
export const BILLING = Object.freeze({ plan: 'plan', api: 'api' });

/** The key of this PC's account while its organization isn't known yet. */
const THIS_PC = 'machine:';

/**
 * Whether a terminal's Claude reports from a server or WSL (through the terminal), not on this PC.
 * @param {Tab | null | undefined} tab
 */
export const isRemoteAgent = tab => !!tab?.agent?.remote;

/** How the key of an account whose organization is known starts. */
const ORG_KEY = 'org:';
/** Whether an account's key names its organization: the same key is then the same account, on any computer. @param {string} key */
export const isOrgKey = key => key.startsWith(ORG_KEY);

/**
 * The key of the account a terminal's Claude runs on: its organization's, else its machine's, else (a server that
 * said nothing yet) its own. Without a terminal, or for one on this PC, the account signed in here.
 * @param {Tab | null | undefined} tab
 * @param {Account | null} pc the account signed in on this PC, once known
 */
export function accountKey(tab, pc) {
  if (!tab || !isRemoteAgent(tab)) return pc?.org ? ORG_KEY + pc.org : THIS_PC;
  const a = tab.account;
  if (a?.org) return ORG_KEY + a.org;
  if (a?.machine) return `machine:${a.machine}`;
  return `tab:${tab.id}`;
}

/**
 * Whether an account a server's Claude reported is for the terminal's last session. The hook reads the account in the
 * background, so one session's may come after the next session started, or even ended. A report without a session is
 * taken, as is one before the terminal reported any session.
 * @param {string | null | undefined} latest the last session the terminal's agent reported, running or ended
 * @param {string | null | undefined} session the session the account was read for
 */
export const accountFromSession = (latest, session) => !session || !latest || latest === session;

/**
 * The entry for an account, made when missing.
 * @param {Map<string, AccountState>} accounts
 * @param {string} key
 */
export const accountState = (accounts, key) => {
  let a = accounts.get(key);
  if (!a) accounts.set(key, a = { limits: null, plan: null, billing: null });
  return a;
};

/**
 * Limits that came for an account: kept unless it has newer ones.
 * @param {Map<string, AccountState>} accounts
 * @param {string} key
 * @param {PlanLimits | null} limits
 */
export function keepLimits(accounts, key, limits) {
  const a = accountState(accounts, key);
  if (limits && (!a.limits || a.limits.at <= limits.at)) a.limits = limits;
}

/**
 * What an account turned out to be: what was kept under the key it had (this PC before its organization came, a
 * server terminal before its account did) goes to its own, unless that has newer limits.
 * @param {Map<string, AccountState>} accounts
 * @param {string} from
 * @param {string} to
 */
export function moveAccount(accounts, from, to) {
  const old = accounts.get(from);
  if (from === to || !old) return;
  keepLimits(accounts, to, old.limits);
  const now = accountState(accounts, to);
  now.plan ??= old.plan;
  now.billing ??= old.billing;
  accounts.delete(from);
}

/**
 * The Claude limits a terminal shows: its account's.
 * @param {Tab | null | undefined} tab
 * @param {Map<string, AccountState>} accounts
 * @param {Account | null} pc
 * @returns {PlanLimits | null}
 */
export const claudeLimitsFor = (tab, accounts, pc) => accounts.get(accountKey(tab, pc))?.limits ?? null;

/**
 * Whether a terminal's account is on a Pro, Max or Team plan, so its costs are "API value": unless it pays per prompt,
 * its plan's name or its limits came. Without a terminal, this PC's account.
 * @param {Tab | null | undefined} tab
 * @param {Map<string, AccountState>} accounts
 * @param {Account | null} pc
 */
export function subscribedFor(tab, accounts, pc) {
  const a = accounts.get(accountKey(tab, pc));
  if (!a || a.billing === BILLING.api) return false;
  return !!(a.plan || a.billing === BILLING.plan || a.limits?.fiveHour || a.limits?.sevenDay);
}

/**
 * Whether the refresh (which asks the account signed in on this PC) keeps a terminal's limits fresh: it runs on that
 * account, here or on a server signed in to the same one.
 * @param {Tab | null | undefined} tab
 * @param {Account | null} pc
 */
export const refreshedHere = (tab, pc) => accountKey(tab, pc) === accountKey(null, pc);
