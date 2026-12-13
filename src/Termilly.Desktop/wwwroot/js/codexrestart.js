// @ts-check
// Starts Codex again in its terminal after it updated itself and ended (codexupdate.js says when).
import { on, EVENTS } from './store.js';
import { typeAtPrompt } from './terminals.js';
import { restartCommand, lastLines } from './codexupdate.js';

/** When each terminal last started Codex again. @type {WeakMap<object, number>} */
const restarted = new WeakMap();

on(EVENTS.commandEnding, (/** @type {{ tab: Tab, exitCode: number | null }} */ { tab, exitCode }) => {
  const term = tab.view?.term;
  const command = tab.running?.command ?? '';
  if (!term || tab.exited) return;
  const now = Date.now();
  const again = restartCommand({ command, lines: lastLines(term), exitCode, now, lastRestart: restarted.get(tab) ?? null });
  if (!again) return;
  restarted.set(tab, now);
  typeAtPrompt(tab, again);
});
