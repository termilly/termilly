// @ts-check
// Closing a workspace as the user asks for it (the sidebar's workspace menu, the Minimal view's workspace list): asked
// first when it has terminals, with the choice to erase its history too; always asked when a team run is at work in it,
// which then closes for now.

import { state, tabsOf } from './store.js';
import { closeWorkspace } from './workspaces.js';
import { confirmWithOption } from './dialogs.js';
import { removeHistory, HISTORY_KIND } from './historysize.js';
import { runsOf, teamAction } from './teamstate.js';
import { RUN_STATE, TEAM_ACTION } from './constants.js';

/** The menu item's label. */
export const CLOSE_WORKSPACE_LABEL = 'Close workspace';

/** How long after a workspace closes its history is erased: its terminals' last output is written as they close. */
const ERASE_AFTER_MS = 1500;

/**
 * Closes a workspace once the user agrees: its terminals go to Recently closed, or with its history erased too.
 * @param {Workspace} ws
 */
export async function askCloseWorkspace(ws) {
  const n = tabsOf(ws).length;
  const working = runsOf(ws).filter(run => run.state !== RUN_STATE.closed);
  const terminals = n ? `Its ${n} terminal${n === 1 ? '' : 's'} will be closed. You can reopen them from Recently closed.` : '';
  // Asked: whether its history goes too (its terminals, their output and commands), else they're in Recently closed.
  const erase = working.length || (n && state.settings.interface.confirmCloseWorkspace) ? await confirmWithOption({
    title: `Close “${ws.name}”?`,
    body: [terminals, runsWord(working), state.workspaces.length === 1 ? 'This is your last workspace.' : ''].filter(Boolean).join(' '),
    confirm: CLOSE_WORKSPACE_LABEL,
    option: 'Also erase its history: these terminals, their output and their commands',
  }) : false;
  if (erase === null) return;
  for (const run of working) teamAction(run.id, TEAM_ACTION.closeForNow).catch(() => {});
  closeWorkspace(ws);
  if (erase) eraseWorkspaceHistory(ws.name);
}

/**
 * What closing does to the team runs at work in the workspace, in a sentence; nothing when there are none.
 * @param {import('./teamstate.js').TeamRun[]} runs
 */
function runsWord(runs) {
  if (!runs.length) return '';
  const names = runs.map(run => `“${run.name}”`).join(', ');
  return runs.length === 1 ? `The team run ${names} is still working here: it closes for now, and you can resume it later.`
    : `The team runs ${names} are still working here: they close for now, and you can resume them later.`;
}

/**
 * A closed workspace's history goes: its closed terminals with their output, and the commands run in them.
 * @param {string} name
 */
function eraseWorkspaceHistory(name) {
  setTimeout(() => {
    removeHistory({ kinds: [HISTORY_KIND.closed, HISTORY_KIND.commands], workspaces: [name] }, false).catch(() => {});
  }, ERASE_AFTER_MS);
}
