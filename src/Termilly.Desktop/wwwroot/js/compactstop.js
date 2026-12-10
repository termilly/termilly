// @ts-check
// Whether the agent's session file says its turn was just stopped (Esc, or the Termilly view's Stop). No hook reports
// that, and Claude Code doesn't always clear its progress report when it happens, so the agent would show as working
// until its next turn. Pure: the lines known and the lines that came, in; yes or no, out.

import { COMPACT_KIND } from './constants.js';

/**
 * Whether lines that just came end the session on a turn stopped now: the newest of the new ones is an "interrupted"
 * line. Older lines that changed may come with it; one with newer lines after it (a prompt since) is old news.
 * @param {{ key: string }[]} known the lines the view had
 * @param {{ key: string, kind: string }[]} came the lines that came (new ones and changed ones)
 */
export function stoppedNow(known, came) {
  const had = new Set(known.map(line => line.key));
  return came.filter(line => !had.has(line.key)).at(-1)?.kind === COMPACT_KIND.interrupted;
}
