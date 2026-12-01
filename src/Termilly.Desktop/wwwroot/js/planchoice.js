// @ts-check
// Which Claude plan limits a terminal shows, and whether its account is on a plan (plan.js keeps the figures). One
// person may use several accounts, on other machines or switching when one runs out, and Claude Code's status line
// doesn't say which: so a terminal shows what its own Claude last reported. Until then a terminal on this PC shows
// what the refresh read for the account signed in here; one whose Claude reports from a server or WSL shows none,
// since that may be another account.

/** @typedef {{ used: number, resetsAt: number | null }} PlanWindow */
/**
 * session: the session whose status line reported them (none for the refresh's).
 * @typedef {{ fiveHour: PlanWindow | null, sevenDay: PlanWindow | null, at: number, session?: string | null }} PlanLimits
 */

/**
 * Whether a terminal's Claude reports from a server or WSL (through the terminal), not on this PC.
 * @param {Tab | null | undefined} tab
 */
export const isRemoteAgent = tab => !!tab?.agent?.remote;

/**
 * The limits a terminal's own Claude reported, while it still runs that session: after it, the terminal may run another
 * Claude signed in to another account (a switch after one ran out), whose figures come with its first status line.
 * @param {Tab | null | undefined} tab
 * @returns {PlanLimits | null}
 */
export function ownLimitsOf(tab) {
  const own = tab?.planLimits;
  if (!own) return null;
  const now = tab?.agent?.session;
  return !own.session || !now || own.session === now ? own : null;
}

/**
 * The Claude limits a terminal shows: its own Claude's, else on this PC the account signed in here, else none.
 * @param {Tab | null | undefined} tab
 * @param {PlanLimits | null} local what the refresh read for this PC's account
 * @returns {PlanLimits | null}
 */
export const claudeLimitsFor = (tab, local) => ownLimitsOf(tab) ?? (isRemoteAgent(tab) ? null : local);

/**
 * Whether a terminal's account is on a Pro or Max plan, so its costs are "API value": its own limits came, or on this
 * PC, the plan's name or the refresh's limits did. Without a terminal, this PC's account.
 * @param {Tab | null | undefined} tab
 * @param {string | null | undefined} subscription this PC's plan ('claude auth status')
 * @param {PlanLimits | null} local
 */
export function subscribedFor(tab, subscription, local) {
  const own = ownLimitsOf(tab);
  if (own?.fiveHour || own?.sevenDay) return true;
  return !isRemoteAgent(tab) && !!(subscription || local?.fiveHour || local?.sevenDay);
}
