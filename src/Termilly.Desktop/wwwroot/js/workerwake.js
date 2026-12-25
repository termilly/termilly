// @ts-check
// What workers tell the agent that started them (js/workers.js, js/worktreedone.js): typed now, or, while its agent
// isn't running (it ended, or its terminal sleeps), held and typed once it runs again.

import { runningAgent } from './store.js';
import { typeToAgent } from './agenttyping.js';
import { goesOnWith } from './worktreebusy.js';

/** Lines held for a starter whose agent isn't running. @type {WeakMap<Tab, string[]>} */
const waiting = new WeakMap();

/**
 * Types a line to a starter's agent, now or once it runs again.
 * @param {Tab} parent
 * @param {string} line
 */
export function tellStarter(parent, line) {
  if (runningAgent(parent)) void goesOnWith(parent, typeToAgent(parent, line));
  else waiting.set(parent, [...(waiting.get(parent) ?? []), line]);
}

/** A starter's agent runs again: what was held for it is typed. @param {Tab} parent */
export function typeWaiting(parent) {
  const lines = waiting.get(parent);
  if (!lines?.length || !runningAgent(parent)) return;
  waiting.delete(parent);
  for (const line of lines) void goesOnWith(parent, typeToAgent(parent, line));
}
