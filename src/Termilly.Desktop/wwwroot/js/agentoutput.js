// @ts-check
// Which terminals' output is saved. An agent's chat is in its own files (the Termilly view and the agent itself read it
// from there), so what its terminal shows isn't saved a second time for search (js/earlier.js leaves it out too).
import { runningAgent } from './store.js';
import { AGENT_KIND } from './constants.js';

/**
 * Whether a closed terminal's output goes into history (js/panes.js): not with an agent running in it.
 * @param {Tab} tab
 */
export const savedWhenClosed = tab => !runningAgent(tab);

/**
 * Whether a terminal's output goes into the session snapshot (js/snapshot.js), to show again at the next start.
 * Not Claude Code's with a session to resume: it wipes the terminal and draws the session again as it resumes, and
 * its spinner would have the whole scrollback saved every time.
 * @param {Tab} tab
 */
export const savedInSnapshot = tab => !(runningAgent(tab) === AGENT_KIND.claude && tab.agent?.session);
