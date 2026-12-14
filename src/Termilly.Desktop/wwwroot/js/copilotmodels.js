// @ts-check
// The models GitHub Copilot's account may use, as the host read them from its newest session (CopilotUsage.cs), for
// the status bar's model picker. Asked for each time the picker opens: a session may have said more since.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';

/** How long the picker waits for the list before it opens with what it has. */
const ANSWER_MS = 2000;

/** @type {string[]} */
let models = [];
/** @type {(() => void)[]} */
let waiting = [];

onHost(HOST.copilotModels, m => {
  models = m.models ?? [];
  for (const done of waiting) done();
  waiting = [];
});

/** The list, asked for again and waited for, at most ANSWER_MS. @returns {Promise<string[]>} */
export function freshCopilotModels() {
  const answered = new Promise(resolve => {
    waiting.push(() => resolve(undefined));
    setTimeout(resolve, ANSWER_MS);
  });
  send(PAGE.copilotModels, {});
  return answered.then(() => models);
}
