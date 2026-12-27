// @ts-check
// Where a chat's next prompt goes (rules: js/nextpromptrules.js; research/mockups/focus-worktree-prompt): the button
// beside the box, once the agent had its first prompt, and its menu. With New worktree on, a line over the text says what
// will open, and offers to take the uncommitted files along. js/sentprompts.js sends the prompt.

import { state, runningAgent, isRemote, emit, EVENTS, GROUPS } from './store.js';
import { ICONS, escapeHtml } from './ui.js';
import { find } from './dom.js';
import { showMenu, SIDE, HINT_CHECK, SEPARATOR } from './popups.js';
import { agentKind } from './agentkinds.js';
import { agentSessionOf } from './agentsession.js';
import { updateSettings } from './preferences.js';
import { repoOf, tabFolder, refreshGit } from './gitstatus.js';
import { GIT_TAB } from './gitwindowstate.js';
import { worktreesFull } from './worktreemake.js';
import { WORKS_IN, WORKS_IN_LABEL } from './worksinrules.js';
import { AFTER, AFTER_ROWS, KNOWS, NEW_WORKTREE, nextOffered as offered, knowsOf, goesText, copyText, kindsText, fromBranch } from './nextpromptrules.js';

/** The line over the box's text (js/compactcomposer.js), and its choice to copy the uncommitted files. */
const GOES = '.cv-goes';
/** The button's class while the next prompt goes to a new agent. */
export const AWAY_CLASS = 'away';
const COPY = '.cv-goes input';
/** The files by kind, which opens them in the Git window. */
const FILES = '.cv-goes-files';

/**
 * What a chat's box picked: whether the next prompt goes to a new agent, what that knows, whether the uncommitted files
 * stay, and why the last one couldn't go.
 * @typedef {{ away: boolean, knows: string | null, leaveFiles: boolean, problem: string | null }} NextPick
 */
/** @type {WeakMap<Tab, NextPick>} */
const picks = new WeakMap();
/** @param {Tab} tab */
function pickOf(tab) {
  const pick = picks.get(tab) ?? { away: false, knows: null, leaveFiles: false, problem: null };
  picks.set(tab, pick);
  return pick;
}

/** The button's icon and words. @param {HTMLElement} button @param {string} icon @param {string} text */
export function fillPlace(button, icon, text) {
  button.innerHTML = `${icon}<span class="cv-where-text"></span>`;
  find(button, '.cv-where-text').textContent = text;
}

/** @param {Tab} tab */
const repoHere = tab => (isRemote(tab) ? null : repoOf(tabFolder(tab)));

/**
 * Whether the box offers the choice.
 * @param {Tab} tab
 * @param {boolean} prompted whether its session has a prompt already
 */
export const nextOffered = (tab, prompted) => offered({
  agent: tab.exited ? null : runningAgent(tab), remote: isRemote(tab), team: !!tab.team, worker: !!tab.worker, inRepo: !!repoHere(tab), prompted,
});

/** Whether the terminal's agent can copy its conversation to a new one. @param {Tab} tab */
const canCopy = tab => !!agentKind(runningAgent(tab)).fork && !!agentSessionOf(tab);

/** Whether New worktree is picked, also while it can't be offered (its repository isn't seen now). @param {Tab} tab */
export const picksAway = tab => !!picks.get(tab)?.away;

/** Whether the next prompt goes to a new agent. @param {Tab} tab @param {boolean} prompted */
export const goesAway = (tab, prompted) => picksAway(tab) && nextOffered(tab, prompted);

/**
 * What a prompt that goes to a new agent takes along.
 * @param {Tab} tab
 * @returns {{ knows: string, copyFiles: boolean }}
 */
export const takesAlong = tab => ({ knows: knowsOf(pickOf(tab).knows, canCopy(tab)), copyFiles: !pickOf(tab).leaveFiles && !!repoHere(tab)?.changed });

/**
 * The next prompt goes to the agent here again (Esc in an empty box); false when it did already.
 * @param {Tab} tab
 */
export function backHere(tab) {
  const pick = picks.get(tab);
  if (!pick?.away) return false;
  Object.assign(pick, { away: false, problem: null });
  return true;
}

/** A prompt went to a new agent: the next one goes as After sending says. @param {Tab} tab */
export function wentAway(tab) {
  if (state.settings.agents.afterSending === AFTER.keep) pickOf(tab).problem = null;
  else backHere(tab);
}

/** A prompt couldn't go: why shows over the text, which is back in the box. @param {Tab} tab @param {string | null} problem */
export const couldntGo = (tab, problem) => { pickOf(tab).problem = problem; };

/**
 * Shows the button, while the choice is offered, and the line over the text.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {HTMLButtonElement} button
 * @param {boolean} prompted
 */
export function showNext(tab, el, button, prompted) {
  showGoes(tab, el, goesAway(tab, prompted));
  if (!nextOffered(tab, prompted)) return;
  const away = pickOf(tab).away;
  const repo = repoHere(tab);
  // In a worktree of its own the agent's place is that branch, said by its name.
  const branch = tab.worktree?.branch ?? (repo?.worktree ? repo.branch : null);
  const text = away ? NEW_WORKTREE : branch ?? WORKS_IN_LABEL[WORKS_IN.folder];
  const shown = `next:${away}:${text}`;
  button.hidden = false;
  if (button.dataset.shown === shown) return;
  button.dataset.shown = shown;
  button.dataset.place = away || branch ? WORKS_IN.worktree : WORKS_IN.folder;
  button.classList.toggle(AWAY_CLASS, away);
  button.disabled = false;
  button.title = `Next prompt goes to: ${text}`;
  fillPlace(button, away || branch ? ICONS.git : ICONS.folder, text);
}

/**
 * The line over the text: what will open, or why it couldn't, and the uncommitted files.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 * @param {boolean} away
 */
function showGoes(tab, el, away) {
  const line = /** @type {HTMLElement | null} */ (el.querySelector(GOES));
  if (!line || (!away && line.hidden)) return;
  const { problem, leaveFiles } = pickOf(tab);
  const repo = repoHere(tab);
  const count = repo?.changed ?? 0;
  const kinds = kindsText(repo ?? {});
  const shown = away ? JSON.stringify([problem, takesAlong(tab).knows, count, kinds, leaveFiles]) : '';
  line.hidden = !away;
  if (!away || line.dataset.shown === shown) return;
  line.dataset.shown = shown;
  line.classList.toggle('problem', !!problem);
  line.innerHTML = `${ICONS.git}<span class="cv-goes-text">${escapeHtml(problem ?? goesText(takesAlong(tab).knows))}</span>`
    + `${count ? `<label><input type="checkbox"${leaveFiles ? '' : ' checked'}>${copyText(count)}</label><button class="link-btn cv-goes-files" title="Open in the Git window">${kinds}</button>` : ''}`;
}

/**
 * Wires the line's choice and link in a view.
 * @param {Tab} tab
 * @param {HTMLElement} el the view
 */
export function wireGoes(tab, el) {
  el.addEventListener('change', e => {
    const box = /** @type {HTMLInputElement} */ (e.target);
    if (box.matches?.(COPY)) pickOf(tab).leaveFiles = !box.checked;
  });
  el.addEventListener('click', e => {
    const files = /** @type {Element} */ (e.target).closest?.(FILES);
    if (files) emit(EVENTS.openGit, { folder: tabFolder(tab), show: GIT_TAB.changes, agent: tab });
  });
}

/**
 * The button's menu.
 * @param {Tab} tab
 * @param {HTMLElement} button
 * @param {() => void} changed draws the button and the line again
 */
export function openNextMenu(tab, button, changed) {
  // The branch and the count of uncommitted files, as they are now.
  refreshGit();
  showMenu(nextMenu(tab, changed), button, { side: SIDE.above });
}

/**
 * @param {Tab} tab
 * @param {() => void} changed
 * @returns {import('./popups.js').MenuEntry[]}
 */
function nextMenu(tab, changed) {
  const pick = pickOf(tab);
  const agent = agentKind(runningAgent(tab)).short;
  const copies = canCopy(tab);
  const knows = knowsOf(pick.knows, copies);
  const branch = repoHere(tab)?.branch;
  const full = worktreesFull();
  const after = AFTER_ROWS.find(row => row.value === state.settings.agents.afterSending) ?? AFTER_ROWS[0];
  /** @param {Partial<NextPick>} now */
  const set = now => { Object.assign(pick, { problem: null }, now); changed(); };
  /** @param {string} value @param {string} label @param {string} detail @param {boolean} [disabled] */
  const known = (value, label, detail, disabled = false) => ({ label, detail, disabled, picked: knows === value, pickHint: HINT_CHECK, action: () => set({ knows: value, away: true }) });
  return [
    { label: 'Next prompt goes to', heading: true },
    { label: WORKS_IN_LABEL[WORKS_IN.folder], detail: `The agent here, on ${fromBranch(branch)}`, icon: ICONS.folder, picked: !pick.away, pickHint: HINT_CHECK, action: () => set({ away: false }) },
    { label: NEW_WORKTREE, detail: full ?? 'A new agent on a branch of its own', icon: ICONS.git, disabled: !!full, picked: pick.away, pickHint: HINT_CHECK, action: () => set({ away: true }) },
    SEPARATOR,
    { label: 'The new agent knows', heading: true },
    known(KNOWS.conversation, 'This conversation', copies ? 'All of it so far' : `${agent} can’t copy it to a new agent`, !copies),
    known(KNOWS.prompt, 'Only the prompt', 'Starts fresh'),
    SEPARATOR,
    { label: `Starts from ${fromBranch(branch)}`, detail: 'The branch checked out here', icon: ICONS.git, disabled: true },
    { label: 'After sending', detail: after.label, submenu: () => AFTER_ROWS.map(row => ({
      label: row.label, detail: row.detail, picked: row.value === after.value, pickHint: HINT_CHECK, action: () => updateSettings(GROUPS.agents, { afterSending: row.value }),
    })) },
  ];
}
