// @ts-check
// An agent whose "/" commands are its own screens (Copilot's lists, panels, pickers, and what a command prints): "/"
// in the Chat view shows its terminal whole, with the keyboard, until the user is done and it's back at its empty
// prompt. Done is left without running a command (Esc, Backspace), or a key pressed after the last command ran: what a
// command printed (/changelog) stays to be read till then. A command that starts a turn goes back to the feed. A whole
// command sent from the prompt box shows the terminal too: its session's events never hold what it prints.

import { AGENT_STATE } from './constants.js';

/** How long the agent has to draw its list once "/" is typed, before its empty prompt can mean the user is done (ms). */
const DRAW_MS = 500;
/** What Enter types into a terminal. */
const ENTER = '\r';

/**
 * @typedef {{ since: number, entered: number, keyed: number, keys: { dispose(): void } }} Shown
 * since: when "/" was typed; entered: when Enter was last pressed in the terminal since (0: not yet); keyed: when any
 * key was; keys: the terminal's key listener
 */

/** @type {WeakMap<Tab, Shown>} */
const shown = new WeakMap();

/**
 * "/" was typed into the agent: its terminal shows till the user is done, the keys pressed in it followed.
 * @param {Tab} tab
 * @param {{ onData(listener: (data: string) => void): { dispose(): void } }} term xterm's Terminal
 * @param {() => number} now
 * @param {boolean} [ran] a whole command was sent from the prompt box (/changelog): what it prints stays till a key
 */
export function showCommands(tab, term, now, ran = false) {
  shown.get(tab)?.keys.dispose();
  const since = now();
  const s = /** @type {Shown} */ ({ since, entered: ran ? since : 0, keyed: 0 });
  s.keys = term.onData(data => {
    s.keyed = now();
    if (data.includes(ENTER)) s.entered = s.keyed;
  });
  shown.set(tab, s);
}

/**
 * Whether the agent's terminal shows for its "/" commands now; once the user is done, false from then on.
 * @param {Tab} tab
 * @param {boolean} atEmptyPrompt whether the agent shows its empty input line, nothing of its own open
 * @param {() => number} now
 */
export function commandsShown(tab, atEmptyPrompt, now) {
  const s = shown.get(tab);
  if (!s) return false;
  const done = tab.exited || tab.agent?.state === AGENT_STATE.working
    || (atEmptyPrompt && now() - s.since > DRAW_MS && (!s.entered || s.keyed > s.entered));
  if (!done) return true;
  s.keys.dispose();
  shown.delete(tab);
  return false;
}
