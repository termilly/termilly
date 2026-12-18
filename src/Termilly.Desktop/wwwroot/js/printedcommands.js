// @ts-check
// The Chat view's feed gets what a command picked from the agent's own "/" list printed (Copilot's /changelog), which
// its session's events never hold: the block it prints on its screen in the few seconds after the list closes, once
// it stops changing, becomes a reply in the feed. Kept per session, so the feed keeps it when the host sends all its
// lines again. Not while the agent works: a command that starts a turn has its reply in the events.

import { COMPACT_KIND, AGENT_STATE } from './constants.js';
import { lastPrintedBlock } from './printedblock.js';

/** How long after the list closes its command may print (ms). */
const WATCH_MS = 5000;
/** How long a printed block must stay the same to be read whole (ms): the agent may draw it in more than one go. */
const SETTLE_MS = 300;
/** The feed lines' keys that this module gives, apart from the host's. */
const KEY_PREFIX = 'printed:';

/**
 * @typedef {{ listOpen: boolean, before: string | null, until: number, seen: string | null, timer: number }} Watch
 * listOpen: whether the agent's list shows; before: its last printed block as the list opened; until: when watching
 * ends (0: not watching); seen: the new block as last read, till it settles; timer: the check once it has
 * @typedef {{ session: string | null, line: import('./protocol.js').CompactLine, after: string | null }} Printed
 */

/** @type {WeakMap<Tab, Watch>} */
const watches = new WeakMap();
/** @type {WeakMap<Tab, Printed[]>} */
const kept = new WeakMap();

/**
 * Follows the agent's "/" list and what its command prints after it closes: a block printed, and settled, joins the
 * feed. Returns whether it did.
 * @param {Tab} tab
 * @param {{ session?: string | null, lines: import('./protocol.js').CompactLine[] }} c the view's state
 * @param {() => string[]} read the screen's rows (and the scrollback's above them), read only while it watches
 * @param {boolean} listShown whether the agent's "/" list shows now
 * @param {() => void} again reads the screen again, when nothing else would
 */
export function followCommands(tab, c, read, listShown, again) {
  const w = watches.get(tab) ?? { listOpen: false, before: null, until: 0, seen: null, timer: 0 };
  watches.set(tab, w);
  if (listShown) {
    if (!w.listOpen) w.before = lastPrintedBlock(read());
    w.listOpen = true;
    w.until = 0;
    return false;
  }
  if (w.listOpen) Object.assign(w, { listOpen: false, until: Date.now() + WATCH_MS, seen: null });
  if (!w.until) return false;
  if (Date.now() > w.until || tab.agent?.state === AGENT_STATE.working) {
    w.until = 0;
    return false;
  }
  const block = lastPrintedBlock(read());
  if (!block || block === w.before) return false;
  if (block !== w.seen) {
    w.seen = block;
    clearTimeout(w.timer);
    w.timer = window.setTimeout(again, SETTLE_MS);
    return false;
  }
  w.until = 0;
  const line = { key: `${KEY_PREFIX}${Date.now()}`, kind: COMPACT_KIND.reply, text: block };
  const list = kept.get(tab) ?? [];
  list.push({ session: c.session ?? null, line, after: c.lines.at(-1)?.key ?? null });
  kept.set(tab, list);
  c.lines.push(line);
  return true;
}

/**
 * The host's lines with what was read off the screen in the session put back where it came, after the line that was
 * last then (the host sent them all again).
 * @param {Tab} tab
 * @param {string | null | undefined} session
 * @param {import('./protocol.js').CompactLine[]} lines
 */
export function withPrinted(tab, session, lines) {
  const out = [...lines];
  for (const p of (kept.get(tab) ?? []).filter(p => p.session === (session ?? null))) {
    const at = p.after === null ? -1 : out.findIndex(line => line.key === p.after);
    out.splice(at + 1, 0, p.line);
  }
  return out;
}
