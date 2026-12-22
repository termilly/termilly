// @ts-check
// The check Implement runs before anyone reviews the work: a command of the user's, in a hidden shell where the work is, as a
// schedule's command runs. It passes when the command ends with 0.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { newId } from './store.js';
import { plainText } from './schedulereport.js';

/** The longest a check may take before it's stopped. */
const LIMIT_SECONDS = 1800;

/** @typedef {{ passed: boolean, stopped: boolean, output: string }} CheckResult */

/** The checks going, by run. @type {Map<string, (result: CheckResult) => void>} */
const going = new Map();

/**
 * Starts a check.
 * @param {import('./todorun.js').RunPlace} place
 * @param {string} command
 * @returns {{ id: string, done: Promise<CheckResult> }} id: its run, which Stop ends
 */
export function startCheck({ folder, profile }, command) {
  const id = newId('c');
  const done = new Promise(resolve => going.set(id, resolve));
  send(PAGE.scheduleRun, { runId: id, profile: profile.id, cwd: folder, command, limitSeconds: LIMIT_SECONDS });
  return { id, done };
}

onHost(HOST.scheduleEnded, async m => {
  const answer = going.get(m.runId ?? '');
  if (!answer) return;
  going.delete(m.runId);
  const output = await plainText(m.tail ?? '');
  send(PAGE.scheduleForget, { runIds: [m.runId] });
  answer({ passed: !m.stopped && !m.error && m.exitCode === 0, stopped: !!m.stopped, output: m.error || output });
});
