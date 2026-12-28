// @ts-check
// An agent's first run in the Chat view (js/compact.js): before it reports anything it may ask for a theme, a login or
// an API key on screens of its own, most of which no card can show. They're told by what they lack, the agent's input
// line, not by their words, which change from one version to the next: one that stays a moment opens the drawer on the
// terminal, which closes once the agent is at its prompt.

import { inputTopRow, screenRows } from './compactdrawer.js';
import { readMenu } from './compactcard.js';

/**
 * How long a screen without the agent's input line stays before it's taken for setup, in milliseconds: an agent that
 * starts as usual draws its input line, and reports, sooner after its first words than that.
 */
export const SETUP_AFTER_MS = 1000;
/** The same while the agent takes over another one's chat: a slow start mustn't uncover the terminal. */
export const SETUP_HANDED_MS = 4000;
/** The type of xterm's buffer a full-screen program draws in. */
const ALTERNATE = 'alternate';

/**
 * The screen row a command's output starts on: what's above is the shell's. The screen's top when that isn't known
 * (a shell without marks), scrolled away, or the program draws on a screen of its own.
 * @param {any} term xterm's Terminal
 * @param {{ outputMarker?: any, outputOffset?: number } | null | undefined} running the command running in the terminal
 */
function outputRow(term, running) {
  const buffer = term.buffer.active;
  const marker = running?.outputMarker;
  if (!marker || marker.isDisposed || buffer.type === ALTERNATE) return 0;
  return Math.max(0, marker.line + (running?.outputOffset ?? 0) - buffer.baseY);
}

/**
 * Whether an agent that hasn't reported yet shows a screen of its setup: something drawn, and no input line. Null while
 * it has drawn nothing (it loads, or goes from one screen to the next).
 * @param {any} term xterm's Terminal
 * @param {{ running?: { outputMarker?: any, outputOffset?: number } | null, fullScreenOnly?: boolean, mark?: string | null }} how
 *   fullScreenOnly: its setup is full screen, so plain lines it prints are something else (Codex updating itself); mark: what
 *   its input line starts with, where that's known: Codex's setup has headings that start as another agent's would ("> ")
 * @returns {boolean | null}
 */
export function setupOnScreen(term, { running, fullScreenOnly = false, mark = null }) {
  if (fullScreenOnly && term.buffer.active.type !== ALTERNATE) return false;
  const from = outputRow(term, running);
  const rows = screenRows(term);
  if (!rows.slice(from).some(row => row.trim())) return null;
  const input = inputTopRow(term);
  return input < from || !rows[input].startsWith(mark ?? '');
}

/**
 * Keeps since when each terminal has shown its agent's setup.
 * @param {() => number} now the clock, in milliseconds
 */
export function setupWatch(now) {
  /** @type {WeakMap<object, number>} */
  const since = new WeakMap();
  return {
    /**
     * How long until what the terminal shows counts as setup, in milliseconds: 0 once it does, null when it shows none.
     * A blank screen leaves it as it was, so the drawer doesn't close between two screens.
     * @param {object} tab
     * @param {boolean | null} shows setupOnScreen's answer
     * @param {number} [after] how long it has to stay
     * @returns {number | null}
     */
    msLeft(tab, shows, after = SETUP_AFTER_MS) {
      if (shows === false) since.delete(tab);
      else if (shows && !since.has(tab)) since.set(tab, now());
      const at = since.get(tab);
      return at === undefined ? null : Math.max(0, at + after - now());
    },
  };
}

/** The app's own, on the page's clock. */
export const setup = setupWatch(() => performance.now());

/**
 * The keys under a picker Copilot draws with no box, in its input box's place: its permission dialogs have theirs
 * inside their box (compactcard.js copilotMenu), and its question with choices names others (copilotform.js).
 */
const PICKER_KEYS = /↑\/↓\s+to navigate\b.*\benter to select\b/i;

/**
 * Whether the screen ends with a picker of Copilot's own: "How do you want to sign in?", which Copilot 1.0.129 shows
 * as it starts signed out, or once its sign-in has run out, while it says it works (its own report, agentstatus.js).
 * @param {string[]} rows the screen's rows
 */
export function pickerOnScreen(rows) {
  const last = rows.findLast(row => row.trim());
  return !!last && PICKER_KEYS.test(last) && !!readMenu(rows);
}

/**
 * Keeps which terminals show their agent signing in: from its picker to its input box, as the screens between them
 * (a device code to type in the browser, the wait for it) are the terminal's to show too.
 */
export function signInWatch() {
  /** @type {WeakSet<object>} */
  const open = new WeakSet();
  return {
    /**
     * Whether the terminal shows a sign-in now.
     * @param {object} tab
     * @param {boolean} picker its picker is on the screen
     * @param {boolean} atInput the agent shows its empty input box, or has left
     */
    shows(tab, picker, atInput) {
      if (picker) open.add(tab);
      else if (atInput) open.delete(tab);
      return open.has(tab);
    },
  };
}

/** The app's own. */
export const signIn = signInWatch();
