// @ts-check
// Where a new agent works (rules: js/worksinrules.js): beside the Termilly view's box, an agent that has no prompt yet
// says whether it will work in this folder or in a git worktree of its own, and a click changes it for this
// terminal (Settings › Terminal › Agents says what it starts as). With a worktree picked, sending the first prompt
// makes it (a branch named after the prompt, the folder Worktrees.cs puts beside the repository), starts the same
// agent there in this terminal's place, and types the prompt once it's ready. After that the button only names the
// branch.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, runningAgent, isRemote } from './store.js';
import { ICONS } from './ui.js';
import { find } from './dom.js';
import { showMenu, SIDE } from './popups.js';
import { showToast } from './toasts.js';
import { newTab, closeTab } from './panes.js';
import { AGENTS, agentOfCommand } from './agentkinds.js';
import { repoOf, tabFolder } from './gitstatus.js';
import { markWorktree } from './worktree.js';
import { terminalReady } from './together.js';
import { copyOut } from './textmenu.js';
import { WORKS_IN, WORKS_IN_LABEL, WORKS_IN_DETAIL, MOST_TRIES, offered, worksIn, branchOf, numbered } from './worksinrules.js';

/** The button beside the box (js/compactcomposer.js). */
export const WHERE_BUTTON = '[data-cv-tool="where"]';
/** The picked row's mark, at its end; its icon stays. */
const NOW = '•';
/** What git and the host say of a branch or folder that's there already: the next name is tried. */
const TAKEN = /already exists/i;
/**
 * How long the agent gets to be ready in its worktree, in ms: it asks first whether the new folder is trusted, and
 * waits for the user's answer.
 */
const START_WAIT_MS = 600_000;
/** Who copied a prompt that couldn't be sent, as Clipboard shows it. */
const SOURCE = 'Prompt box';
/** Terminals whose first prompt is on its way to a worktree: a second Send waits it out. @type {WeakSet<Tab>} */
const moving = new WeakSet();

/** Whether a terminal's first prompt is on its way to a worktree. @param {Tab} tab */
export const isMoving = tab => moving.has(tab);

/** @param {string} place */
const iconOf = place => (place === WORKS_IN.worktree ? ICONS.git : ICONS.folder);

/** Where the terminal's agent will work. @param {Tab} tab */
const placeOf = tab => worksIn(tab.worksIn, state.settings.agents.workIn);

/**
 * Whether the box offers the choice.
 * @param {Tab} tab
 * @param {boolean} prompted whether its session has a prompt already
 */
function offers(tab, prompted) {
  const repo = repoOf(tabFolder(tab));
  // A terminal in a window of its own stays there: its agent works where it started.
  return offered({
    agent: tab.exited || tab.detached ? null : runningAgent(tab), remote: isRemote(tab), team: !!tab.team, worker: !!tab.worker,
    inWorktree: !!tab.worktree || !!repo?.worktree, inRepo: !!repo, prompted,
  });
}

/** The branch of the worktree a terminal's agent works in: one Termilly made, or one the terminal was opened in. @param {Tab} tab */
function worktreeBranch(tab) {
  if (!runningAgent(tab)) return null;
  if (tab.worktree) return tab.worktree.branch;
  const repo = isRemote(tab) ? null : repoOf(tabFolder(tab));
  return repo?.worktree ? repo.branch ?? null : null;
}

/**
 * Shows the button: the choice while it's offered, a worktree's branch for an agent working in one, else nothing.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {boolean} prompted
 */
export function showWorksIn(tab, el, prompted) {
  const button = /** @type {HTMLButtonElement} */ (find(el, WHERE_BUTTON));
  const choice = offers(tab, prompted);
  const branch = choice ? null : worktreeBranch(tab);
  button.hidden = !choice && !branch;
  if (button.hidden) return;
  const place = choice ? placeOf(tab) : WORKS_IN.worktree;
  const text = branch ?? WORKS_IN_LABEL[place];
  const shown = `${place}:${text}`;
  if (button.dataset.shown === shown) return;
  button.dataset.shown = shown;
  button.dataset.place = place;
  button.disabled = !choice;
  button.title = branch ? `Works in ${tab.worktree?.path ?? tabFolder(tab)}` : `Works in: ${text}`;
  button.innerHTML = `${iconOf(place)}<span class="cv-where-text"></span>`;
  find(button, '.cv-where-text').textContent = text;
}

/**
 * Wires the button of a view.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {() => void} changed draws the button again
 */
export function wireWorksIn(tab, el, changed) {
  const button = find(el, WHERE_BUTTON);
  button.addEventListener('click', () => {
    const now = placeOf(tab);
    const rows = [WORKS_IN.folder, WORKS_IN.worktree].map(place => ({
      label: WORKS_IN_LABEL[place], detail: WORKS_IN_DETAIL[place], icon: iconOf(place), picked: place === now, pickHint: NOW,
      action: () => {
        tab.worksIn = place;
        changed();
      },
    }));
    showMenu([{ label: 'Works in', heading: true }, ...rows], button, { side: SIDE.above });
  });
}

/**
 * Whether the first prompt goes to a worktree made for it.
 * @param {Tab} tab
 * @param {boolean} prompted
 */
export const startsInWorktree = (tab, prompted) => offers(tab, prompted) && placeOf(tab) === WORKS_IN.worktree;

/**
 * Makes the worktree a prompt names; a name that's taken is tried again with a number.
 * @param {string | null} folder
 * @param {string} prompt
 */
async function makeWorktree(folder, prompt) {
  const branch = branchOf(prompt);
  let made = await request(PAGE.worktreeCreate, { folder, branch });
  for (let n = 2; !made.ok && TAKEN.test(made.message) && n <= MOST_TRIES; n++) {
    made = await request(PAGE.worktreeCreate, { folder, branch: numbered(branch, n) });
  }
  return made;
}

/**
 * Sends a terminal's first prompt to a worktree made for it: the same agent starts there, in this terminal's place,
 * and gets the prompt once it's ready (`type` sends it as the box would). False when the worktree couldn't be made:
 * the terminal stays as it is, and a note says why. A prompt the agent there never got ready for is copied, with a
 * note, so it isn't lost.
 * @param {Tab} tab
 * @param {string} prompt
 * @param {(tab: Tab, prompt: string) => unknown} type
 * @returns {Promise<boolean>}
 */
export async function sendToWorktree(tab, prompt, type) {
  moving.add(tab);
  try {
    return await moveToWorktree(tab, prompt, type);
  } finally {
    moving.delete(tab);
  }
}

/**
 * @param {Tab} tab
 * @param {string} prompt
 * @param {(tab: Tab, prompt: string) => unknown} type
 */
async function moveToWorktree(tab, prompt, type) {
  const agent = runningAgent(tab);
  const doc = tab.view?.el.ownerDocument ?? document;
  const made = await makeWorktree(tabFolder(tab), prompt);
  if (!made.ok) {
    showToast({ text: `The worktree couldn’t be made: ${made.message}` }, doc);
    return false;
  }
  if (!state.tabs.has(tab.id)) return true; // closed meanwhile: the worktree is there, in the Git window
  // A profile that starts this agent itself (Claude Code's) does so there too; else the agent's own command is typed.
  const starts = state.profiles.find(p => p.id === tab.profile)?.startCommand;
  const next = markWorktree(newTab({ wsId: tab.wsId, profile: tab.profile, cwd: made.path, command: !agent || agentOfCommand(starts) === agent ? null : AGENTS[agent].program }), made);
  // The one it replaces had nothing in it: no entry in the closed terminals' history.
  tab.noHistory = true;
  closeTab(tab);
  const ready = await terminalReady(next, Date.now() + START_WAIT_MS);
  if (ready && state.tabs.has(next.id) && runningAgent(next)) {
    await type(next, prompt);
  } else {
    copyOut(prompt, SOURCE);
    showToast({ text: 'The agent didn’t start in the worktree. Your prompt is copied: paste it there.' }, next.view?.el.ownerDocument ?? document);
  }
  return true;
}
