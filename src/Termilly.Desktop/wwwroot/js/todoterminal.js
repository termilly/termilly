// @ts-check
// A To do task dropped on a terminal where an agent runs (js/terminals.js takes the drop): that agent starts on it, asked
// what Implement asks a new one, or with To do set to Implement's window (the default), that window opens on the task instead. Sent
// to the agent, the task is In progress for its terminal, and goes to Review as Implement's does: when the
// agent calls finish_task, or on another computer (an SSH host), when its turn ends. Nobody reviews it before the user.

import { state, on, profileOf, runningAgent, EVENTS } from './store.js';
import { AGENT_STATE } from './constants.js';
import { focusTab } from './panes.js';
import { confirmProduction } from './environments.js';
import { typeToAgent } from './agenttyping.js';
import { agentFolder } from './compactdrop.js';
import { inputLine } from './compactdrawer.js';
import { keepBeforeAgent } from './gitsafety.js';
import { showToast, TOAST } from './toasts.js';
import { teamRunHolding } from './teamstate.js';
import { everyTask, findTask, setStatus, workedIn } from './todo.js';
import { pathsFor } from './todofiles.js';
import { implementPrompt, remotePrompt, statusOf, TASK_STATUS } from './todolist.js';
import { STAGE, fitPlan } from './todoplan.js';
import { implementsByPrompt } from './implementstart.js';
import { openImplementTasks } from './implementwindow.js';
import { implementing, reviewAtTurnEnd, serverOf, ALREADY_IMPLEMENTING } from './todoactions.js';

/** @typedef {import('./todoactions.js').ImplementPlace} ImplementPlace */

const NOT_OPEN = 'Only an open task can be implemented. Set it back to Open first';
const NEEDS_ANSWER = 'This agent is waiting for your answer. Answer it, then drop the task again';
const UNSENT_TEXT = 'This agent’s prompt has text you haven’t sent. Send or clear it, then drop the task again';
const STILL_WORKING = 'This agent is still working. Drop the task again when it’s done';

/** Why a task can't be implemented now, whoever does it; '' when it can. @param {TodoTask} task */
function cantStart(task) {
  if (implementing(task) || teamRunHolding(task)) return ALREADY_IMPLEMENTING;
  return statusOf(task) === TASK_STATUS.open ? '' : NOT_OPEN;
}

/**
 * Why the agent in a terminal can't start on a task now; '' when it can.
 * @param {TodoTask} task
 * @param {Tab} tab
 */
const cantStartIn = (task, tab) => cantStart(task) || cantTake(tab, task.id);

/**
 * Why the agent in a terminal can't be sent a task now; '' when it can.
 * @param {Tab} tab
 * @param {string} id the task's
 */
function cantTake(tab, id) {
  // What's typed into an open question answers it.
  if (tab.agent?.state === AGENT_STATE.needsInput) return NEEDS_ANSWER;
  // The task would be sent as the end of what the user is writing.
  if (tab.view?.term && inputLine(tab.view.term)) return UNSENT_TEXT;
  // Elsewhere the end of its turn says the task is done, so it's given one at a time, between turns.
  return serverOf(tab) && (tab.agent?.state === AGENT_STATE.working || hasOther(tab, id)) ? STILL_WORKING : '';
}

/** Whether another task is In progress in a terminal. @param {Tab} tab @param {string} id */
const hasOther = (tab, id) => everyTask().some(({ task }) => task.id !== id && task.terminal === tab.id && statusOf(task) === TASK_STATUS.progress);

/** Whether the agent can't start on a task now, saying why. @param {TodoTask} task @param {Tab} tab */
function refuses(task, tab) {
  const why = cantStartIn(task, tab);
  if (why) showToast({ text: why, state: TOAST.failed });
  return !!why;
}

/**
 * Where the agent in a terminal works; null when its folder isn't known.
 * @param {Tab} tab
 * @returns {ImplementPlace | null}
 */
function placeOf(tab) {
  const profile = profileOf(tab);
  const server = serverOf(tab);
  const folder = server ? tab.remoteCwd ?? agentFolder(tab) : agentFolder(tab);
  return profile && folder ? { folder, profile, server } : null;
}

/** Whether a task is still In progress for a terminal: it can be set back to Open meanwhile. @param {string} id @param {Tab} tab */
function stillOn(id, tab) {
  const found = findTask(id);
  return found && statusOf(found.task) === TASK_STATUS.progress && found.task.terminal === tab.id ? found : null;
}

/**
 * Starts the agent that runs in a terminal on a task.
 * @param {Tab} tab
 * @param {string} id the task's
 */
export async function implementIn(tab, id) {
  const asked = findTask(id);
  if (!asked) return;
  const place = placeOf(tab);
  const server = serverOf(tab);
  const prompt = server ? remotePrompt(asked.task) : implementPrompt(asked.task, undefined, pathsFor(asked.task, place));
  if (refuses(asked.task, tab) || !(await confirmProduction([tab], 'Send the task', prompt))) return;
  // The question took a while: the task, the terminal or its agent can be gone, or busy.
  const found = findTask(id);
  const kind = runningAgent(tab);
  if (!found || !kind || state.tabs.get(tab.id) !== tab || refuses(found.task, tab)) return;
  setStatus(found.ref, id, TASK_STATUS.progress, {
    terminal: tab.id, plan: fitPlan({ by: kind }, [kind]), stage: { what: STAGE.working, round: 0 }, ...(place ? { workedIn: workedIn(place, tab.id) } : {}),
  });
  focusTab(tab);
  const session = tab.agent?.session;
  // Another agent can be started there meanwhile, in another folder say.
  const sameAgent = () => runningAgent(tab) === kind && (!session || tab.agent?.session === session);
  // As before any agent Implement starts: what's uncommitted is kept first, so what this one does can be undone.
  if (place && !place.server) await keepBeforeAgent(place.folder);
  let why = '';
  const ready = () => !(why = cantTake(tab, id));
  const sent = await typeToAgent(tab, prompt, { settle: true, ready, wanted: () => !!stillOn(id, tab) && sameAgent() });
  const now = stillOn(id, tab);
  if (!now) return;
  if (sent) {
    if (server) reviewAtTurnEnd(tab.id, id, server);
    return;
  }
  setStatus(now.ref, id, TASK_STATUS.open);
  showToast({ text: why || `The agent ended before it got “${now.task.text}”. The task is open again`, state: TOAST.failed });
}

/** Implement's window on a dropped task. @param {string} id the task's */
async function openWindowOn(id) {
  const found = findTask(id);
  if (!found) return;
  const why = cantStart(found.task);
  if (why) showToast({ text: why, state: TOAST.failed });
  else await openImplementTasks(found.ref, [found.task]);
}

on(EVENTS.taskDrop, (/** @type {{ tab: Tab, id: string }} */ { tab, id }) => void (implementsByPrompt() ? implementIn(tab, id) : openWindowOn(id)));
