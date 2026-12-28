// @ts-check
// An agent that asks the terminal for a background and text colour of its own (GitHub Copilot's navy) sits on the theme's
// instead, as the others do: what it asks for is left out. Any other program still gets the colours it asks for.

import { on, runningAgent, EVENTS } from './store.js';
import { agentKind, agentOfCommand } from './agentkinds.js';
import { wireAgentFills } from './agentfills.js';
import { wirePictureNames } from './pictureline.js';

/** The sequences that set the terminal's text and background colour (OSC 10 and 11), and those that give the theme's back. */
const OSC_FOREGROUND = 10;
const OSC_BACKGROUND = 11;
const THEME_COLORS = '\x1b]110\x07\x1b]111\x07';
/** What a program sends in a colour's place to ask which one it is. */
const ASKS = '?';

/** Terminals whose program set colours that were let through. @type {WeakSet<Tab>} */
const colored = new WeakSet();

/**
 * The agent in a terminal: the one its shell says was started (known at once), or the one the host sees there (a moment later).
 * @param {Tab} tab
 */
function agentIn(tab) {
  const agent = agentOfCommand(tab.running?.command) ?? runningAgent(tab);
  return agent ? agentKind(agent) : null;
}

/** Whether the agent in a terminal keeps to the theme's colours. @param {Tab} tab */
const keepsTheme = tab => !!agentIn(tab)?.setsColors;

/**
 * @param {Tab} tab
 * @param {any} term xterm
 */
export function wireAgentColors(tab, term) {
  const asked = (/** @type {string} */ data) => {
    if (data.split(';').every(color => color === ASKS)) return false; // only asks: xterm answers
    if (keepsTheme(tab)) return true;
    colored.add(tab);
    return false;
  };
  term.parser.registerOscHandler(OSC_FOREGROUND, asked);
  term.parser.registerOscHandler(OSC_BACKGROUND, asked);
  wireAgentFills(term, () => agentIn(tab)?.fills ?? []);
  wirePictureNames(term, () => !!agentIn(tab)?.namesPictures);
}

// A shell that didn't say the agent was started: it may have set its colours before the host saw it there. Where the shell said,
// none got through, and colours set before it (the user's own, by a shell script) stay.
on(EVENTS.tab, tab => {
  if (!tab || !colored.has(tab) || agentOfCommand(tab.running?.command) || !keepsTheme(tab)) return;
  colored.delete(tab);
  tab.view?.term?.write(THEME_COLORS);
});
