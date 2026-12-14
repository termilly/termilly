// @ts-check
// The done card of an agent in a worktree (research/mockups/worktrees, Done A): under the agent's last answer, what
// its branch holds (WorktreeWork.cs) and where the work goes: a pull request (the Git window's own Push and Create
// pull request), a merge into the branch the repository's folder is on (with Undo), the changes in the Git window, or
// away with it. It is looked at again when a turn ends; while the agent works the card only says so. The rules are
// worktreedonerules.js.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { state, runningAgent, isRemote, persist, on, emit, EVENTS } from './store.js';
import { isAgentWorking } from './agentline.js';
import { agentKind } from './agentkinds.js';
import { escapeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { showToast } from './toasts.js';
import { askOn, GIT_TAB } from './gitwindowstate.js';
import { gitHubOf, askGitHub, whyNoGitHub } from './github.js';
import { openPush, openPullRequest, canPush } from './gitwrite.js';
import { openCleanup, removeWorktree } from './worktree.js';
import { DONE, DO, PROMPT, stateOf, actionsOf, summary, stateWord, warning, labelOf, rowLine } from './worktreedonerules.js';

/** @typedef {import('./worktreedonerules.js').Work} Work */
/** @typedef {import('./worktreedonerules.js').PullRequest} PullRequest */

/**
 * What is known of a terminal's worktree. asked: a look is under way; again: something changed meanwhile, so another
 * follows; acting: a button's work is under way, and the buttons wait; filesOpen: the file list was opened or folded by
 * hand (null: as its length says).
 * @typedef {{ work: Work | null, pr: PullRequest | null, asked: boolean, again: boolean, acting: boolean, filesOpen: boolean | null }} Known
 */

/** @type {WeakMap<Tab, Known>} */
const known = new WeakMap();
/** What draws a terminal's chat again. @type {WeakMap<Tab, () => void>} */
const redraws = new WeakMap();
/** What types a prompt to a terminal's agent, as its chat box would. @type {WeakMap<Tab, (text: string) => unknown>} */
const typers = new WeakMap();

/** The card's buttons say what they do in this. */
const ACTION_ATTR = 'data-done';
/** The card's first line folds and opens the file list. */
const FOLD_ATTR = 'data-done-fold';
/** A longer file list starts folded, so the card's buttons stay in sight. */
const FILES_SHOWN_OPEN = 10;

/** @param {Tab} tab */
const knownOf = tab => {
  let k = known.get(tab);
  if (!k) known.set(tab, k = { work: null, pr: null, asked: false, again: false, acting: false, filesOpen: null });
  return k;
};

/** Whether a terminal has a done card to keep: an agent in a worktree Termilly made, on this computer. @param {Tab} tab */
const has = tab => !!tab.worktree && !isRemote(tab) && !tab.team && !tab.worker;

/** @param {Tab} tab */
const stateNow = tab => {
  const k = knownOf(tab);
  return stateOf({ work: k.work, busy: isAgentWorking(tab), merged: tab.worktree?.merged ?? null, pr: k.pr });
};

/**
 * Draws the card again, and the terminal's row (its line says Ready).
 * @param {Tab} tab
 */
function changed(tab) {
  redraws.get(tab)?.();
  emit(EVENTS.tab, tab);
}

/**
 * The branch's pull request, when GitHub is there and the branch has commits; null otherwise (only a hint).
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Work} work
 * @returns {Promise<PullRequest | null>}
 */
async function pullRequestOf(wt, work) {
  if (!work.commits || !(await gitHubOf(wt.repo)).available) return null;
  return askGitHub(PAGE.githubPrFor, { root: wt.repo, branch: wt.branch }).catch(() => null);
}

/**
 * Looks at what a terminal's worktree holds, and draws its card. One look at a time: a second asked meanwhile follows.
 * @param {Tab} tab
 */
export async function lookAtWork(tab) {
  const wt = tab.worktree;
  if (!wt || !has(tab)) return;
  const k = knownOf(tab);
  if (k.asked) return void (k.again = true);
  k.asked = true;
  try {
    const answer = await request(PAGE.worktreeWork, { repo: wt.repo, path: wt.path, branch: wt.branch, into: wt.base ?? null });
    k.work = answer.ok ? answer.work : null;
    k.pr = k.work ? await pullRequestOf(wt, k.work) : null;
  } finally {
    k.asked = false;
  }
  if (!state.tabs.has(tab.id)) return;
  changed(tab);
  if (k.again) {
    k.again = false;
    lookAtWork(tab);
  }
}

// A turn ended: what the branch holds now. While the agent works, the card only says so.
on(EVENTS.agent, tab => {
  const t = /** @type {Tab} */ (tab);
  if (!has(t)) return;
  if (isAgentWorking(t)) redraws.get(t)?.();
  else lookAtWork(t);
});

/**
 * What a terminal's row says in place of its branch (Ready, Merged), or null.
 * @param {Tab} tab
 */
export function doneRowLine(tab) {
  if (!has(tab)) return null;
  const merged = tab.worktree?.merged;
  const work = merged ?? known.get(tab)?.work;
  return work ? rowLine(stateNow(tab), work) : null;
}

/**
 * The changed files, each with its lines added and removed.
 * @param {Work} work
 */
const filesHtml = work => `<div class="cv-done-files">${work.files.map(f => `<span class="cv-done-file" title="${escapeHtml(f.path)}">${escapeHtml(f.path)}</span>`
  + `<span class="cv-done-lines">${f.added ? `<span class="cv-done-add">+${f.added}</span>` : ''}${f.removed ? ` <span class="cv-done-del">-${f.removed}</span>` : ''}</span>`).join('')}</div>`;

/**
 * The chevron that folds the file list, or opens it.
 * @param {boolean} open
 */
const foldHtml = open => `<button class="cv-done-chevron" aria-expanded="${open}" title="${open ? 'Hide files' : 'Show files'}">${open ? ICONS.chevronUp : ICONS.chevronDown}</button>`;

/**
 * The card's first line: the mark, who, what, and how it stands; with a file list, the whole line folds it.
 * @param {string} icon
 * @param {string} who
 * @param {string} job
 * @param {string} says
 * @param {boolean | null} [open] whether the file list is open; null when there is none
 */
const topHtml = (icon, who, job, says, open = null) => `<div class="cv-done-top"${open === null ? '' : ` ${FOLD_ATTR}`}>${icon}<span class="cv-done-who">${escapeHtml(who)}</span>`
  + `<span class="cv-done-job">${escapeHtml(job)}</span><span class="cv-done-state">${escapeHtml(says)}</span>${open === null ? '' : foldHtml(open)}</div>`;

/**
 * Whether a terminal's file list is open: as it was opened or folded by hand, else open while short.
 * @param {Known} k
 * @param {Work} work
 */
const filesOpen = (k, work) => k.filesOpen ?? work.files.length <= FILES_SHOWN_OPEN;

/**
 * Folds or opens a terminal's file list.
 * @param {Tab} tab
 */
function toggleFiles(tab) {
  const k = knownOf(tab);
  if (!k.work) return;
  k.filesOpen = !filesOpen(k, k.work);
  redraws.get(tab)?.();
}

/**
 * The done card of a terminal's worktree; nothing while its branch holds nothing.
 * @param {Tab} tab
 */
export function doneHtml(tab) {
  if (!has(tab)) return '';
  const k = knownOf(tab);
  const now = stateNow(tab);
  const merged = tab.worktree?.merged;
  if (now === DONE.none || (!k.work && !merged)) return '';
  const base = merged?.base ?? k.work?.base ?? '';
  const agent = agentKind(runningAgent(tab) ?? '').short;
  const work = /** @type {Work} */ (k.work ?? { commits: 0, files: [], uncommitted: 0, conflicts: [], base });
  const showsFiles = now !== DONE.merged && now !== DONE.pr && work.files.length > 0;
  const open = showsFiles ? filesOpen(k, work) : null;
  const top = now === DONE.merged && merged ? topHtml(ICONS.tick, `Merged into ${merged.base}`, `${merged.commits} commit${merged.commits === 1 ? '' : 's'}`, stateWord(now))
    : now === DONE.pr && k.pr ? topHtml(ICONS.git, `Pull request #${k.pr.number}`, tab.worktree?.branch ?? '', stateWord(now, k.pr))
      : topHtml(ICONS.git, tab.worktree?.branch ?? '', k.work ? summary(k.work) : '', stateWord(now), open);
  const warn = warning(now, work);
  const buttons = actionsOf(now, work).map((action, i) => `<button class="btn small${i === 0 && action !== DO.undo && action !== DO.openPr ? ' primary' : ''}" ${ACTION_ATTR}="${action}"${k.acting ? ' disabled' : ''}>${escapeHtml(labelOf(action, { state: now, base, agent }))}</button>`).join('');
  return `<div class="cv-done ${now}">${top}${open ? filesHtml(work) : ''}${warn ? `<div class="cv-done-warn">${escapeHtml(warn)}</div>` : ''}`
    + `${now === DONE.pr ? '<div class="cv-done-note">The worktree stays until the request is merged or closed.</div>' : ''}${buttons ? `<div class="cv-done-acts">${buttons}</div>` : ''}</div>`;
}

/**
 * A pull request for the branch, with the Git window's own dialogs: Push first when there is something to push (it
 * asks, and Create pull request follows), else Create pull request.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Document} doc
 */
async function pullRequest(wt, doc) {
  const github = await gitHubOf(wt.repo);
  if (!github.available) return void showToast({ text: whyNoGitHub(github) }, doc);
  /** @type {import('./gitsafety.js').Ask} */
  const ask = (type, payload) => askOn(null, type, payload);
  const repo = await ask(PAGE.gitviewStatus, { folder: wt.path });
  /** @type {import('./gitwrite.js').WriteContext} */
  const ctx = { repo, ask, refresh: async () => {}, showGitError: async text => { showToast({ text }, doc); }, github };
  await (canPush(repo) ? openPush(ctx) : openPullRequest(ctx));
}

/**
 * Merges the branch into the one the repository's folder is on; the card then says so, with Undo.
 * @param {Tab} tab
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Document} doc
 */
async function merge(tab, wt, doc) {
  // Into the branch the button named: the folder may be on another by now, and the host refuses then.
  const merged = await request(PAGE.worktreeMerge, { repo: wt.repo, branch: wt.branch, into: knownOf(tab).work?.base });
  if (!merged.ok) return void showToast({ text: merged.message }, doc);
  wt.merged = { commit: merged.commit, base: merged.base, commits: merged.commits };
  persist();
  emit(EVENTS.gitChanged);
  if (state.settings.agents.mergeRemovesWorktree) await removeMerged(wt, merged.base, doc);
}

/**
 * Settings remove a merged worktree (and its branch): its terminals close, and a note says what went.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {string} base
 * @param {Document} doc
 */
async function removeMerged(wt, base, doc) {
  const gone = await removeWorktree(wt, { deleteBranch: state.settings.agents.mergeDeletesBranch, force: false });
  showToast({ text: gone.ok ? `Merged into ${base}. The worktree is removed.` : `Merged into ${base}. The worktree couldn’t be removed: ${gone.message}` }, doc);
}

/**
 * Takes the card's merge out again.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Document} doc
 */
async function undoMerge(wt, doc) {
  const undone = await request(PAGE.worktreeUndoMerge, { repo: wt.repo, commit: wt.merged?.commit, into: wt.merged?.base });
  if (!undone.ok) return void showToast({ text: undone.message }, doc);
  wt.merged = null;
  persist();
  emit(EVENTS.gitChanged);
}

/**
 * The changes in the Git window, on the worktree: everything on the branch, or what isn't committed when that is all.
 * @param {NonNullable<Tab['worktree']>} wt
 * @param {Work | null} work
 */
function seeChanges(wt, work) {
  if (work?.commits) emit(EVENTS.openGit, { folder: wt.path, show: GIT_TAB.history, commit: { hash: work.head, since: work.from, title: `On ${wt.branch}` } });
  else emit(EVENTS.openGit, { folder: wt.path, show: GIT_TAB.changes });
}

/**
 * Does what a button of the card says.
 * @param {Tab} tab
 * @param {string} action
 */
async function act(tab, action) {
  const wt = tab.worktree;
  const k = knownOf(tab);
  if (!wt || k.acting) return;
  const doc = tab.view?.el.ownerDocument ?? document;
  k.acting = true;
  redraws.get(tab)?.();
  try {
    if (action === DO.see) seeChanges(wt, k.work);
    else if (action === DO.openPr && k.pr) send(PAGE.openUrl, { url: k.pr.url });
    else if (action === DO.commit) await typers.get(tab)?.(PROMPT.commit);
    else if (action === DO.update) await typers.get(tab)?.(PROMPT.update(k.work?.base ?? ''));
    else if (action === DO.pr) await pullRequest(wt, doc);
    else if (action === DO.merge) await merge(tab, wt, doc);
    else if (action === DO.undo) await undoMerge(wt, doc);
    else if (action === DO.discard || action === DO.cleanup) await openCleanup(tab);
  } finally {
    k.acting = false;
  }
  if (!state.tabs.has(tab.id)) return;
  // The buttons are back at once; what the branch holds now follows.
  redraws.get(tab)?.();
  await lookAtWork(tab);
}

/**
 * Wires the card's buttons in a terminal's chat, and looks at its worktree.
 * @param {Tab} tab
 * @param {HTMLElement} el the chat
 * @param {() => void} draw draws the chat again
 * @param {(text: string) => unknown} type types a prompt to the agent, as the chat box would
 */
export function wireDone(tab, el, draw, type) {
  redraws.set(tab, draw);
  typers.set(tab, type);
  el.addEventListener('click', e => {
    const action = /** @type {HTMLElement | null} */ (targetOf(e).closest(`[${ACTION_ATTR}]`))?.getAttribute(ACTION_ATTR);
    if (action) act(tab, action);
    else if (targetOf(e).closest(`[${FOLD_ATTR}]`)) toggleFiles(tab);
  });
  lookAtWork(tab);
}
