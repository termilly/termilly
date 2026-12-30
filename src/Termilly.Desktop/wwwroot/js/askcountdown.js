// @ts-check
// Claude Code's countdown to blocking a permission request by itself (auto mode), on its screen: "⚠ Claude Code will
// automatically block this request in 1:13, to avoid holding up an unattended session". It ticks each second, and goes
// away once a key is pressed there, while the question stays the same: no part of what tells one question from another.
// Pure: rows in, rows out.

/** The words before the countdown's time ("in 1:13"). */
export const BLOCK_COUNTDOWN = 'Claude Code will automatically block this request in ';
/** All the countdown says, its rows joined. Nothing else may stand in them: other words are the prompt's own. */
const COUNTDOWN = new RegExp(`^\\u26a0\\s*${BLOCK_COUNTDOWN}\\d+:\\d{2}, to avoid holding up an unattended session$`);

/**
 * The last row with words in it above a row; -1 for none.
 * @param {string[]} rows
 * @param {number} below
 */
const lastWords = (rows, below) => rows.slice(0, below).findLastIndex(row => row.trim());

/**
 * A prompt's rows down to its question, without the countdown over it: as Claude Code draws them once it is gone.
 * Only there, in the paragraph right above the question, as a command may say the same words.
 * @param {string[]} rows
 * @returns {string[]}
 */
export function withoutCountdown(rows) {
  let question = lastWords(rows, rows.length);
  while (rows[question - 1]?.trim()) question--;
  const end = lastWords(rows, Math.max(question, 0));
  for (let from = end; from >= 0 && rows[from].trim(); from--) {
    const said = rows.slice(from, end + 1).map(row => row.trim()).join(' ');
    // One blank row stays between the question and what's above it.
    if (COUNTDOWN.test(said)) return [...rows.slice(0, lastWords(rows, from) + 1), '', ...rows.slice(question)];
  }
  return rows;
}
