// @ts-check
// The models Claude Code offers this account, as the host asked it (Features/ClaudeModels.cs): asked for once as the
// page starts. The kept list comes at once and the fresh one when Claude Code has answered; each fills the pickers'
// lists (agentmodels.js), and the status bars redraw with the models' names.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { emit, EVENTS } from './store.js';
import { setClaudeModels } from './agentmodels.js';

onHost(HOST.claudeModels, m => {
  setClaudeModels(/** @type {import('./agentmodels.js').ListedModel[]} */ (m.models ?? []));
  emit(EVENTS.planChanged);
});

/** Asks the host for them: called once, as the page starts. */
export const askClaudeModels = () => send(PAGE.claudeModels, {});
