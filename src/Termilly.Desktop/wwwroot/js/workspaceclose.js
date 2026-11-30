// @ts-check
// Closing a workspace as the user asks for it (the sidebar's workspace menu, the Minimal view's workspace list): asked
// first when it has terminals, with the choice to erase its history too; always asked when a team run is at work in it,
// which then closes for now.

import { state, tabsOf } from './store.js';
import { closeWorkspace } from './workspaces.js';
import { confirmWithOption } from './dialogs.js';
import { removeHistory, HISTORY_KIND } from './historysize.js';
import { showToast, TOAST } from './toasts.js';
import { runsOf, teamAction } from './teamstate.js';
import { RUN_STATE, TEAM_ACTION } from './constants.js';

/** The menu item's label. */
export const CLOSE_WORKSPACE_LABEL = 'Close workspace';

/** How long after a workspace closes its history is erased: its terminals' last output is written as they close. */
const ERASE_AFTER_MS = 1500;

/** How many times closing a workspace closes the runs at work in it, as new ones start meanwhile, before it gives up. */
const CLOSE_ROUNDS = 3;
/** Workspaces being closed (their runs are closing for now): a second Close of one waits for the first. @type {Set<string>} */
const closing = new Set();

/** A workspace's team runs that are at work: not closed for now. @param {Workspace} ws */
const runsAtWork = ws => runsOf(ws).filter(run => run.state !== RUN_STATE.closed);

/**
 * Closes a workspace's runs for now, before it goes. False, with the reason shown, when one couldn't be: the workspace
 * stays, so no run goes on out of sight.
 * @param {Workspace} ws
 */
async function closeRuns(ws) {
  try {
    // Read now, and again after each round: a run may have started, or ended, while the question was open or the
    // others were closing.
    for (let round = 0; round < CLOSE_ROUNDS && runsAtWork(ws).length; round++) {
      await Promise.all(runsAtWork(ws).map(run => teamAction(run.id, TEAM_ACTION.closeForNow)));
    }
    if (runsAtWork(ws).length) throw new Error('another run started');
    return true;
  } catch (e) {
    showToast({ text: `“${ws.name}” stays open: a team run couldn't be closed (${/** @type {Error} */ (e).message})`, state: TOAST.failed });
    return false;
  }
}

/**
 * Closes a workspace once the user agrees: its terminals go to Recently closed, or with its history erased too.
 * @param {Workspace} ws
 */
export async function askCloseWorkspace(ws) {
  const n = tabsOf(ws).length;
  const working = runsAtWork(ws);
  const terminals = n ? `Its ${n} terminal${n === 1 ? '' : 's'} will be closed. You can reopen them from Recently closed.` : '';
  // Asked: whether its history goes too (its terminals, their output and commands), else they're in Recently closed.
  const erase = working.length || (n && state.settings.interface.confirmCloseWorkspace) ? await confirmWithOption({
    title: `Close “${ws.name}”?`,
    body: [terminals, runsWord(working), state.workspaces.length === 1 ? 'This is your last workspace.' : ''].filter(Boolean).join(' '),
    confirm: CLOSE_WORKSPACE_LABEL,
    option: 'Also erase its history: these terminals, their output and their commands',
  }) : false;
  if (erase === null || closing.has(ws.id)) return;
  if (working.length) {
    closing.add(ws.id);
    const closed = await closeRuns(ws).finally(() => closing.delete(ws.id));
    // Gone meanwhile (closed another way): there's nothing left to close.
    if (!closed || !state.workspaces.includes(ws)) return;
  }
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
