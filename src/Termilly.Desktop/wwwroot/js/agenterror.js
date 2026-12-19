// @ts-check
// Why an agent without hooks stopped, read off its screen when it says only that it did (GitHub Copilot reports an
// error with no message, and prints the reason: "✗ You must be logged in to send messages. Please run /login"). Its
// newest line marked as an error is the reason. Rules only, no imports, so the tests can load it on its own.

/** The marks an agent puts before an error line. */
const ERROR_MARKS = ['✗', '✖'];
/** A box's edges around a line, which aren't its words. */
const EDGES = /^[\s│┃║]+|[\s│┃║]+$/g;
/** The longest reason taken, in characters: a notification's body, not a page. */
const MAX_REASON = 300;

/**
 * The newest error line among the rows, without its mark; null when none shows.
 * @param {string[]} rows
 * @returns {string | null}
 */
export function errorIn(rows) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const line = rows[i].replace(EDGES, '');
    const mark = ERROR_MARKS.find(m => line.startsWith(m));
    if (!mark) continue;
    const reason = line.slice(mark.length).trim();
    return reason ? reason.slice(0, MAX_REASON) : null;
  }
  return null;
}

/**
 * The newest error line on a terminal's screen; null when none shows.
 * @param {any} term xterm's Terminal
 */
export function errorOnScreen(term) {
  const buffer = term.buffer.active;
  return errorIn(Array.from({ length: term.rows }, (_, i) => buffer.getLine(buffer.baseY + i)?.translateToString(true) ?? ''));
}
