// @ts-check
// Which terminal is on which branch (research/mockups/worktrees, See A): a terminal in a worktree has the worktree's
// mark at its row's end and names its branch on the row's second line; its title bar names it too, and the window's
// status bar follows the terminal in use into its worktree. The rules are worktreeplacerules.js.

import { state, runningAgent, isRemote, wsById } from './store.js';
import { tabRepo, workspaceRepo } from './gitstatus.js';
import { showsLine } from './agentline.js';
import { escapeHtml, ICONS } from './ui.js';
import { doneRowLine } from './worktreedone.js';
import { LINE, shortBranch, branchLine, namesBranch, lineOf, sameFolder } from './worktreeplacerules.js';
import { branchStart } from './worksinrules.js';

/** @typedef {import('./gitstatus.js').RepoState} RepoState */

/**
 * Where a terminal works: its repository as git last said (null with git status off), whether that is a worktree,
 * and the branch. A worktree Termilly made says so itself while git hasn't been asked yet.
 * @param {Tab} tab
 */
function placeOf(tab) {
  const repo = tabRepo(tab);
  // What Termilly made is this computer's: a shell that went to another machine is no longer in it.
  const made = isRemote(tab) ? null : tab.worktree;
  const inWorktree = repo ? !!repo.worktree : !!made;
  const branch = repo ? (repo.detached ? null : repo.branch ?? null) : made?.branch ?? null;
  return { repo, inWorktree, branch };
}

/**
 * Whether another terminal of the workspace works in a worktree of a repository.
 * @param {Tab} tab
 * @param {RepoState | null} repo
 */
const besideWorktree = (tab, repo) => !!repo && [...state.tabs.values()]
  .some(other => other !== tab && other.wsId === tab.wsId && !!other.worktree && sameFolder(other.worktree.repo, repo.root));

/** What the mark says of a worktree on no branch. */
const NO_BRANCH = 'Works in a worktree of its own';

/** @param {string} branch */
const hover = branch => `Works in a worktree of its own, on ${branch}`;

/**
 * The worktree's mark at a row's end, or nothing for a terminal that is in none.
 * @param {Tab} tab
 */
export function worktreeMarkHtml(tab) {
  const { inWorktree, branch } = placeOf(tab);
  return inWorktree ? `<span class="wt-mark" title="${escapeHtml(branch ? hover(branch) : NO_BRANCH)}">${ICONS.git}</span>` : '';
}

/** What Termilly's branches start with, as Settings name them: a row leaves it out. */
const namedStart = () => branchStart(state.settings.agents.branchNames);

/**
 * A row's second line when it names the branch: nothing when the row names none, or while what the agent does comes
 * first (the caller shows that line then, as before).
 * @param {Tab} tab
 */
export function branchLineHtml(tab) {
  const { repo, inWorktree, branch } = placeOf(tab);
  if (!namesBranch({ inWorktree, agent: !!runningAgent(tab), branch, besideWorktree: !inWorktree && besideWorktree(tab, repo) })) return '';
  if (lineOf({ state: tab.agent?.state, activity: showsLine(tab) }) === LINE.activity) return '';
  // A branch that is ready (or merged) says so in place of its name (js/worktreedone.js).
  const line = doneRowLine(tab) ?? branchLine({ branch: /** @type {string} */ (branch), changed: repo?.changed, ahead: repo?.ahead, start: namedStart() });
  return `<div class="agent-line branch-line" data-tab="${escapeHtml(tab.id)}" title="${escapeHtml(`Branch ${branch}`)}">${escapeHtml(line)}</div>`;
}

/**
 * The branch a terminal's title bar names: its worktree's, short (none on a detached HEAD: the mark alone); null for a
 * terminal in no worktree.
 * @param {Tab} tab
 * @returns {{ text: string, title: string } | null}
 */
export function titleBranch(tab) {
  const { inWorktree, branch } = placeOf(tab);
  if (!inWorktree) return null;
  return branch ? { text: shortBranch(branch, namedStart()), title: hover(branch) } : { text: '', title: NO_BRANCH };
}

/**
 * The repository the window's status bar shows: the workspace's, or the worktree of it the terminal in use works in
 * (one Termilly made, so it is known to be this repository's). `base` is the workspace's own then.
 * @param {Workspace | null | undefined} ws
 * @returns {{ repo: RepoState | null, base: RepoState | null }}
 */
export function windowRepo(ws) {
  const base = workspaceRepo(ws);
  const tab = ws?.focusId ? state.tabs.get(ws.focusId) : null;
  if (!base || !tab?.worktree || tab.detached || !sameFolder(tab.worktree.repo, base.root)) return { repo: base, base: null };
  const own = tabRepo(tab);
  // Still there: a shell that moved to another worktree isn't known to be this repository's.
  return own?.worktree && sameFolder(own.root, tab.worktree.path) ? { repo: own, base } : { repo: base, base: null };
}

/** The window's repository, for the workspace on screen. */
export const shownWindowRepo = () => windowRepo(wsById(state.activeId));
