// @ts-check
// Starts Codex again in its terminal after it updated itself and ended (codexupdate.js says when). Not in a terminal
// Termilly runs for an agent of its own (a worker, a team member): those are started and watched by their own code.
import { on, EVENTS } from './store.js';
import { typeAtPrompt } from './terminals.js';
import { restartCommand, outputLines } from './codexupdate.js';

/** Terminals where the next command to end is the Codex Termilly started again. @type {WeakSet<object>} */
const startedAgain = new WeakSet();

on(EVENTS.commandEnding, (/** @type {{ tab: Tab, exitCode: number | null }} */ { tab, exitCode }) => {
  const term = tab.view?.term;
  const run = tab.running;
  const again = startedAgain.delete(tab);
  if (!term || !run || tab.exited || tab.worker || tab.team) return;
  const command = restartCommand({ command: run.command ?? '', lines: outputLines(term, run), exitCode, startedAgain: again });
  if (!command) return;
  startedAgain.add(tab);
  typeAtPrompt(tab, command);
});
