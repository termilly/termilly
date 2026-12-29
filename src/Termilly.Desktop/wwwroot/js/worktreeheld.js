// @ts-check
// What keeps a done card (js/worktreedone.js) and its Needs you row (js/worktreeasks.js) from asking yet: its agent is
// at it, workers it started are, or, for a worker's card, the agent that started the worker still checks what it did.

import { state, runningAgent, runningBackground, waitingFor, counted } from './store.js';
import { isAgentWorking } from './agentline.js';
import { agentKind } from './agentkinds.js';
import { isBusy } from './worktreebusy.js';
import { liveWorkers } from './newsheld.js';

const WORKER_WORD = 'worker';

/** The agent that started a worker, while its terminal is there. @param {Tab} tab */
const starterOf = tab => (tab.worker ? state.tabs.get(tab.worker.parent) : undefined);

/** Whether the agent that started a worker isn't done yet: it may check the branch, or send the worker on. @param {Tab} tab */
export const isStarterBusy = tab => {
  const starter = starterOf(tab);
  return !!starter && isBusy(starter);
};

/** @param {Tab} tab */
const workersAtIt = tab => liveWorkers(tab, state.tabs.values());

/** Whether a terminal's agent, or a worker it started, is still at it. @param {Tab} tab */
export const isAtIt = tab => isBusy(tab) || workersAtIt(tab) > 0;

/** Whether a terminal's card can't ask where its work goes yet. @param {Tab} tab */
export const isHeld = tab => isAtIt(tab) || isStarterBusy(tab);

/**
 * What a held card says it waits for; '' while its own agent works (the card's own word says that).
 * @param {Tab} tab
 */
export function heldWords(tab) {
  if (isAgentWorking(tab)) return '';
  if (runningBackground(tab)) return waitingFor(tab);
  const workers = workersAtIt(tab);
  if (workers) return `Waiting for ${counted(workers, WORKER_WORD)}`;
  const starter = starterOf(tab);
  return starter && isBusy(starter) ? `${agentKind(runningAgent(starter) ?? '').short} is still working` : '';
}
