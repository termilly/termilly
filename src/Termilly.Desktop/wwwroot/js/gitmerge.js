// @ts-check
// The merge bar in the Git window (#113, research/mockups/merge-conflicts): while git is stopped in the middle of a
// merge, what merges into what and how many conflicts are left; Take a side for the conflict in view, Abort the
// merge, Ask an agent, and Commit the merge once none are left. A rebase, cherry-pick or revert stopped on a conflict
// shows the same panes, but only Abort: it's finished in the terminal.

import { PAGE } from './protocol.js';
import { state, emit, EVENTS, lastFolderOf, runningAgent, unattendedAgents, defaultProfile, sourceOf } from './store.js';
import { PROFILE_SOURCE, TEAM_ACTION } from './constants.js';
import { agentKind } from './agentkinds.js';
import { askOutOfSight } from './agentask.js';
import { escapeHtml } from './ui.js';
import { keepAltArrows } from './panelplaces.js';
import { targetOf } from './dom.js';
import { searching } from './gitsearch.js';
import { confirmDialog } from './dialogs.js';
import { toastHere, TOAST } from './toasts.js';
import { samePath } from './changetree.js';
import { liveRuns, teamAction } from './teamstate.js';
import { commitFrom, fillMergeMessage } from './gitwrite.js';
import { renderList } from './gitlist.js';
import { gw, ui, ask, repoNow, GIT_TAB } from './gitwindowstate.js';
import { els, SIDE, showGitError } from './gitwindowparts.js';
import { writeContext } from './gitcontexts.js';
import { SIDE_TAKE, conflictsOf, readSuggestion } from './gitconflict.js';
import { conflictView, showConflict, showsConflict, takeForCurrent, move, saveNow, suggest } from './gitconflictview.js';

/** @typedef {{ kind: string, into: string, from: string }} MergeState */

const { box, mergeBarEl, commitBoxEl } = els;
/** git's words for what it can stop in the middle of (C#'s MergeKinds). */
const KIND = Object.freeze({ merge: 'merge', rebase: 'rebase', cherryPick: 'cherry-pick', revert: 'revert' });
/** What the bar says is under way, by kind. */
/** @type {Readonly<Record<string, string>>} */
const DOING = Object.freeze({ [KIND.merge]: 'Merging', [KIND.rebase]: 'Rebasing', [KIND.cherryPick]: 'Cherry-picking', [KIND.revert]: 'Reverting' });
/** What the bar's buttons do, as their data-merge says. */
const BAR = Object.freeze({ ours: SIDE_TAKE.ours, theirs: SIDE_TAKE.theirs, both: SIDE_TAKE.both, abort: 'abort', agent: 'agent', commit: 'commit' });
const MERGE_ICON = '<svg viewBox="0 0 16 16"><circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="8.5" r="1.5"/><path d="M4.5 5v6M4.5 5.5c0 2.5 2 3 5.5 3"/></svg>';
/** The longest the bar's Ask an agent label gets while it waits. */
const ASKING = 'Asking';
/** The commit box's class while it holds a merge's message (its own Commit is the bar's Commit the merge). */
const MERGING_BOX = 'mc-merging';
/** Lines of the file shown to the agent before and after the conflict. */
const AROUND = 12;
/** The longest the agent may take: a big conflict's lines take it minutes to write. */
const ASK_SECONDS = 300;

/** The merge under way in the repository shown, or null. */
const mergeNow = () => /** @type {MergeState | null} */ (gw.repo?.merge ?? null);

/** The team run whose team branch is checked out in this folder (its landing worktree), if one is. */
const teamRunAt = (/** @type {string} */ root) => liveRuns().find(run => run.landingFolder && samePath(run.landingFolder, root)) ?? null;

/** @param {number} n */
const conflictsLeft = n => `${n} conflict${n === 1 ? '' : 's'} left`;

// ---- The bar ----

/** Shows the bar while a merge is under way (Changes, not searching), with what can be done now. */
export function showMergeBar() {
  const merge = mergeNow();
  const show = !!merge && gw.tab === GIT_TAB.changes && !searching();
  mergeBarEl.hidden = !show;
  if (!merge) {
    conflictView.file = null;
    commitBoxEl.classList.remove(MERGING_BOX);
    return;
  }
  if (show) mergeBarEl.innerHTML = barHtml(merge);
  if (merge.kind === KIND.merge) fillMergeMessage(commitBoxEl, repoNow().root, `Merge ${merge.from} into ${merge.into || 'HEAD'}`);
  commitBoxEl.classList.toggle(MERGING_BOX, merge.kind === KIND.merge);
}

/** @param {MergeState} merge */
function barHtml(merge) {
  const left = repoNow().conflicted.length;
  const team = !!teamRunAt(repoNow().root);
  const what = `<span class="mc-merging">${MERGE_ICON}${DOING[merge.kind] ?? merge.kind} <b>${escapeHtml(merge.from)}</b>`
    + `${merge.into ? ` into <b>${escapeHtml(merge.into)}</b>` : ''}<i>${left ? conflictsLeft(left) : 'no conflicts left'}</i></span>`;
  const abort = `<button class="btn small danger-outline" data-merge="${BAR.abort}" title="Puts the branch and its files back as before; what's settled so far is kept in Local history">Abort the ${merge.kind}</button>`;
  if (merge.kind !== KIND.merge) return `${what}<span class="mc-note">Finish the ${merge.kind} in the terminal.</span>${abort}`;
  const shown = !!conflictView.file && showsConflict(conflictView.file.path);
  const off = shown ? '' : ' disabled';
  const takes = left ? `<button class="btn small" data-merge="${BAR.ours}"${off}>${team ? 'Take the team\'s' : 'Take yours'}</button>`
    + `<button class="btn small" data-merge="${BAR.theirs}"${off}>${team ? 'Take yours' : 'Take incoming'}</button>`
    + `<button class="btn small" data-merge="${BAR.both}"${off}>Take both</button><span class="mc-sep"></span>` : '';
  const agent = left ? agentButtonHtml(shown) : '';
  const commit = `<button class="btn small primary" data-merge="${BAR.commit}"${left ? ` disabled title="${conflictsLeft(left)}: settle ${left === 1 ? 'it' : 'them'} first"` : ''}>Commit the merge</button>`;
  return `${what}${takes}${abort}${agent}${commit}`;
}

/** @param {boolean} shown */
function agentButtonHtml(shown) {
  const kind = agentFor(repoNow().root);
  const why = gw.server ? 'Ask an agent works on this computer only' : !kind ? 'No coding agent is installed on this computer'
    : !shown ? 'Open a conflicted file first' : `${agentKind(kind).name} suggests how to settle the conflict in view`;
  const off = !gw.server && kind && shown && !asking ? '' : ' disabled';
  return `<button class="btn small" data-merge="${BAR.agent}" title="${escapeHtml(why)}"${off}>${asking ? ASKING : 'Ask an agent'}</button>`;
}

// ---- Which agent ----

/**
 * The agent asked: in a team run's folder, the one that built its tasks; else the one last used in a terminal in
 * this folder; else the first installed (Claude Code, then Codex).
 * @param {string} root
 * @returns {string | null}
 */
function agentFor(root) {
  const installed = unattendedAgents();
  const builder = teamRunAt(root)?.members.find(m => m.role === 'builder' && !m.specialist)?.agent;
  if (builder && installed.includes(builder)) return builder;
  const here = [...state.tabs.values()].filter(tab => samePath(lastFolderOf(tab) ?? '', root)).map(runningAgent).find(Boolean);
  if (here && installed.includes(here)) return here;
  return installed[0] ?? null;
}

// ---- Asking an agent ----

let asking = false;

/** Asks the agent how to settle the conflict in view; its suggestion shows in the result. */
async function askAgent() {
  const kind = agentFor(repoNow().root);
  const profile = state.profiles.find(p => p.id === defaultProfile() && sourceOf(p) === PROFILE_SOURCE.local);
  if (!kind || !profile || !conflictView.file) return;
  const conflict = conflictView.at;
  const asked = conflictView.file;
  asking = true;
  showMergeBar();
  try {
    const { agent, answer } = await askOutOfSight({ kind, folder: repoNow().root, profile, prompt: promptFor(conflict), limitSeconds: ASK_SECONDS });
    const { why, lines } = readSuggestion(answer);
    // Shown only over the file it was asked about: another one opened meanwhile isn't changed by it.
    if (conflictView.file === asked) suggest({ conflict, agent, why, lines });
    else toastHere({ text: `${agent} answered about ${asked.path}: open it and ask again` });
  } catch (e) {
    await showGitError(/** @type {Error} */ (e).message);
  } finally {
    asking = false;
    showMergeBar();
  }
}

/** @param {number} k the conflict asked about */
function promptFor(k) {
  const file = /** @type {import('./gitconflict.js').ConflictFile} */ (conflictView.file);
  const merge = /** @type {MergeState} */ (mergeNow());
  const { index, part } = conflictsOf(file)[k];
  const before = file.parts.slice(0, index).flatMap(p => p.same ?? []).slice(-AROUND);
  const after = file.parts.slice(index + 1).flatMap(p => p.same ?? []).slice(0, AROUND);
  const block = (/** @type {string[]} */ lines) => lines.join('\n') || '(no lines)';
  return [
    `Git stopped merging ${merge.from} into ${merge.into || 'HEAD'} on a conflict in ${file.path}. Nobody is watching, so do not wait for answers, and do not change, create or delete any file.`,
    `Lines just before the conflict:\n${block(before)}`,
    `The checked-out side (${merge.into || 'HEAD'}) has:\n${block(part.ours ?? [])}`,
    `The incoming side (${merge.from}) has:\n${block(part.theirs ?? [])}`,
    `Lines just after it:\n${block(after)}`,
    'Look at the file and what each side was for. Answer with one sentence on how to settle it, then a line with only ---, then exactly the lines that should replace the conflict (no code fences, nothing after them).',
  ].join('\n\n');
}

// ---- Abort and commit ----

async function abort() {
  const merge = /** @type {MergeState} */ (mergeNow());
  const ok = await confirmDialog({
    title: `Abort the ${merge.kind}?`,
    body: `${merge.into || 'The branch'} and its files go back to how they were before the ${merge.kind}. What's settled so far is kept in Local history.`,
    confirm: `Abort the ${merge.kind}`,
  });
  if (!ok) return;
  try {
    await ask(PAGE.gitviewMergeAbort, { root: repoNow().root });
    conflictView.file = null;
    toastHere({ text: `Aborted the ${merge.kind}`, state: TOAST.done });
    emit(EVENTS.gitChanged); // a done card waits for it (js/worktreedone.js)
  } catch (e) {
    await showGitError(/** @type {Error} */ (e).message);
  }
  await ui.refresh();
}

async function commitMerge() {
  const ctx = writeContext();
  if (!ctx) return;
  if (!(await saveNow())) return; // the file changed meanwhile: what's staged isn't what's shown
  conflictView.file = null;
  const run = teamRunAt(ctx.repo.root);
  await commitFrom(commitBoxEl, ctx);
  emit(EVENTS.gitChanged);
  // Committed in a team run's folder while resolving its conflicts with your branch: the check runs on it.
  if (run?.resolve && !run.resolve.commit && !gw.repo?.merge) {
    teamAction(run.id, TEAM_ACTION.mergeCommitted).catch((/** @type {Error} */ e) => showGitError(e.message));
  }
}

// ---- Wiring ----

/** Opens the next or previous conflicted file, at its first or last conflict. @param {number} step */
function openBeyond(step) {
  const paths = repoNow().conflicted.map(f => f.path);
  const here = conflictView.file?.path ?? '';
  const at = paths.indexOf(here);
  const next = paths[at < 0 ? (step > 0 ? 0 : paths.length - 1) : at + step];
  if (!next || next === here) return;
  showConflictHere({ path: next }, step < 0).then(renderList);
  ui.renderTabs();
}

/** @param {{ path: string }} item @param {boolean} [last] */
const showConflictHere = (item, last = false) => showConflict(item, { teamRun: !!teamRunAt(repoNow().root), last }).then(showMergeBar);

ui.showConflict = item => showConflictHere(item);
conflictView.beyond = openBeyond;
conflictView.written = staged => {
  if (staged !== null && gw.selection) gw.selection.side = staged ? SIDE.staged : SIDE.unstaged;
  ui.refresh();
};

mergeBarEl.addEventListener('click', e => {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-merge]'));
  const action = button?.dataset.merge;
  if (!action || /** @type {HTMLButtonElement} */ (button).disabled) return;
  if (action === BAR.abort) abort();
  else if (action === BAR.commit) commitMerge();
  else if (action === BAR.agent) askAgent();
  else takeForCurrent(action);
});

// Ctrl+Enter in the commit box during a merge is Commit the merge: what's settled is written first.
commitBoxEl.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.ctrlKey || mergeNow()?.kind !== KIND.merge) return;
  e.preventDefault();
  e.stopPropagation();
  commitMerge();
}, true);

// Alt+Up and Alt+Down: the previous and next conflict, across files.
/** @param {KeyboardEvent} e */
const goesToConflict = e => e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !!conflictView.file && showsConflict(conflictView.file.path);
keepAltArrows(e => box.contains(/** @type {Node} */ (e.target)) && goesToConflict(e));
box.addEventListener('keydown', e => {
  if (!goesToConflict(e)) return;
  e.preventDefault();
  e.stopPropagation();
  move(e.key === 'ArrowDown' ? 1 : -1);
}, true);

