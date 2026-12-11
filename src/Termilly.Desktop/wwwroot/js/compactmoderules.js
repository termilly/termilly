// @ts-check
// Claude Code's permission modes, as the Termilly view's box offers them (js/compactmode.js): which one its status
// line shows, and how Shift+Tab reaches another. Claude has no command for it: Shift+Tab goes round the modes the
// session offers (Full access only when it was started with it allowed), so the way there is to press and look.
// Rules only, no page.

/** Shift+Tab, as a terminal sends it. */
export const BACK_TAB = '\x1b[Z';

/** Claude's own names for its modes (--permission-mode). */
export const MODE = Object.freeze({ ask: 'default', edits: 'acceptEdits', auto: 'auto', full: 'bypassPermissions', plan: 'plan', never: 'dontAsk' });

/**
 * The modes on offer, in the menu's order, by what they mean to the user; each with its icon's name (ICONS, js/ui.js).
 * @type {readonly { id: string, label: string, icon: 'shieldAsk' | 'shieldEdit' | 'shieldCheck' | 'shieldAlert' }[]}
 */
export const MODES = Object.freeze([
  { id: MODE.ask, label: 'Ask for approval', icon: 'shieldAsk' },
  { id: MODE.edits, label: 'Accept edits', icon: 'shieldEdit' },
  { id: MODE.auto, label: 'Approve for me', icon: 'shieldCheck' },
  { id: MODE.full, label: 'Full access', icon: 'shieldAlert' },
]);

/** What Claude's status line says in each mode; with none of these it asks. */
const SHOWN = Object.freeze([
  [/bypass permissions on/i, MODE.full], [/accept edits on/i, MODE.edits], [/auto mode on/i, MODE.auto],
  [/plan mode on/i, MODE.plan], [/don.t ask on/i, MODE.never],
]);
/** The status line is among the screen's last rows with text. */
const STATUS_ROWS = 4;
/** More presses than Claude has modes: a round that never shows the wanted one ends. */
export const MOST_PRESSES = 6;

/**
 * The mode Claude's screen shows.
 * @param {string[]} rows the screen's rows, top to bottom
 */
export function modeOnScreen(rows) {
  const last = rows.filter(r => r.trim()).slice(-STATUS_ROWS).join('\n');
  return /** @type {string} */ (SHOWN.find(([shown]) => /** @type {RegExp} */ (shown).test(last))?.[1] ?? MODE.ask);
}

/**
 * Presses Shift+Tab until Claude shows the wanted mode. False when the session doesn't offer it: the round came back
 * to where it started, or a press changed nothing.
 * @param {{ wanted: string, read: () => string, press: () => void, changed: (from: string) => Promise<boolean> }} how
 *   read: the mode on the screen now; changed: resolves once the screen shows another mode than `from` (false when it never does)
 */
export async function reachMode({ wanted, read, press, changed }) {
  const start = read();
  for (let presses = 0, now = start; presses < MOST_PRESSES; presses++) {
    if (now === wanted) return true;
    press();
    if (!(await changed(now))) return false;
    now = read();
    if (now === start && now !== wanted) return false;
  }
  return read() === wanted;
}
