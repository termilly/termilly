// @ts-check
// How much a terminal's cost report adds to the day's totals (cost.js). Claude's figure is the session's running total,
// so only what it grew by counts, measured against that session's own last figure: one terminal can carry several
// sessions that report in turn (Claudes in tmux's windows), and measuring against whichever reported last would add
// each one's whole total again at every switch.

/**
 * What a session's new total adds, remembering it as that session's last.
 * @param {Record<string, number>} seen each session's last total in this terminal
 * @param {string | null | undefined} session
 * @param {number} usd the session's total now
 */
export function costIncrease(seen, session, usd) {
  const key = session ?? '';
  const before = seen[key] ?? 0;
  seen[key] = usd;
  return Math.max(0, usd - before);
}
