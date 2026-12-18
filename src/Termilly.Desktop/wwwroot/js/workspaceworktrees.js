// @ts-check
// A workspace's say on worktrees (rules: js/worksinrules.js): whether its new agents each get a worktree of their own
// (js/worktreeopen.js makes it as the terminal opens) and the branch those start from. Set in New workspace, changed
// from the workspace's menu; a mark on its row in the list says it is on. Offered for a workspace whose folder is a
// repository on this computer; one that picked worktrees before its folder was a repository can turn them off.

import { persist, emit, installedAgents, EVENTS } from './store.js';
import { agentKind } from './agentkinds.js';
import { WORKER_AGENTS } from './workerrules.js';
import { ICONS, escapeHtml } from './ui.js';
import { BRANCH_ICON, branchIcon } from './branchicon.js';
import { closeAll, SIDE } from './popups.js';
import { repoOf } from './gitstatus.js';
import { WORKS_IN, WORKSPACE_WORKS_IN_LABEL, worksIn } from './worksinrules.js';
import { CHECKED_OUT } from './newworkspacerules.js';
import { openBranchList } from './branchlist.js';

const WORK_IN_LABEL = 'Agents work in';
export const FROM_LABEL = 'Worktrees start from';
const REVIEW_LABEL = 'Review worker branches';
const REVIEW_NONE = 'Off';
/** What the menu's row says of a workspace that names no branch. */
const FOLLOWS = 'The branch checked out';

/** Whether a workspace's new agents each get a worktree. @param {Workspace} ws */
export const worktreesOn = ws => worksIn(null, ws.agentsWorkIn) === WORKS_IN.worktree;

/** Whether the choice is a workspace's to make: its folder is a repository here, and it isn't a team run's or another computer's. @param {Workspace} ws */
const offered = ws => !!ws.cwd && !!repoOf(ws.cwd) && local(ws);

/** A workspace of this computer's own folder: not a team run's, another computer's or tmux's. @param {Workspace} ws */
const local = ws => !ws.team && !ws.remote && !ws.tmux;

/**
 * The mark on a workspace's row, before its To do count: its agents get a worktree each. It only tells.
 * @param {Workspace} ws
 */
export function workspaceWorktreeMarkHtml(ws) {
  if (!worktreesOn(ws) || !offered(ws)) return '';
  return `<span class="wt-mark ws-wt" title="${escapeHtml(`New agents here get a worktree of their own, from ${ws.worktreesFrom || FOLLOWS.toLowerCase()}`)}">${branchIcon(BRANCH_ICON.mark)}</span>`;
}

/**
 * @param {Workspace} ws
 * @param {Partial<Pick<Workspace, 'agentsWorkIn' | 'worktreesFrom' | 'reviewWorkers'>>} change
 */
function set(ws, change) {
  Object.assign(ws, change);
  persist();
  emit(EVENTS.workspaces);
}

/**
 * The branch list a workspace's worktrees start from (js/branchlist.js), beside its menu row: the branch checked out, or
 * one of the repository's, local or remote.
 * @param {Workspace} ws
 * @returns {import('./popups.js').MenuItem['panel']}
 */
const startPanel = ws => (row, beside) => void openBranchList(row, startListOptions(ws, { side: beside.side, onClose: beside.onClose }));

/**
 * The branch list's options for a workspace: its repository, the branch picked, and a pick saved.
 * @param {Workspace} ws
 * @param {Pick<import('./branchlist.js').BranchListOptions, 'side' | 'onClose'>} where
 * @returns {import('./branchlist.js').BranchListOptions}
 */
const startListOptions = (ws, where) => ({
  root: repoOf(ws.cwd ?? '')?.root || ws.cwd || '', picked: ws.worktreesFrom || CHECKED_OUT, ...where,
  onPick: value => { closeAll(); set(ws, { worktreesFrom: value || null }); },
});

/**
 * Which agent reviews a worker's branch here when its starter names none (js/workerreview.js): off, or one installed.
 * @param {Workspace} ws
 * @returns {import('./popups.js').MenuEntry}
 */
function reviewItem(ws) {
  const now = ws.reviewWorkers ?? '';
  const agents = installedAgents().filter(kind => WORKER_AGENTS.includes(kind));
  return {
    label: REVIEW_LABEL, hint: escapeHtml(now ? agentKind(now).short : REVIEW_NONE),
    submenu: () => [{ label: REVIEW_NONE, picked: !now, action: () => set(ws, { reviewWorkers: undefined }) },
      ...agents.map(kind => ({ label: agentKind(kind).name, picked: kind === now, action: () => set(ws, { reviewWorkers: kind }) }))],
  };
}

/** Whether a workspace's empty page shows the worktrees switch: where its menu shows "Agents work in". @param {Workspace} ws */
export const worktreeSwitchOffered = ws => offered(ws) || (worktreesOn(ws) && local(ws));

/** Whether the branch worktrees start from can be picked: worktrees are on in a repository here. @param {Workspace} ws */
export const startBranchOffered = ws => offered(ws) && worktreesOn(ws);

/** The branch a workspace's worktrees start from, as a button shows it: the one named, else the one checked out. @param {Workspace} ws */
export const startBranchName = ws => ws.worktreesFrom || repoOf(ws.cwd ?? '')?.branch || FOLLOWS;

/** Turns a workspace's worktrees on or off. @param {Workspace} ws @param {boolean} on */
export const setWorktreesOn = (ws, on) => set(ws, { agentsWorkIn: on ? WORKS_IN.worktree : undefined });

/**
 * Opens the branch list under a button, to pick the branch a workspace's worktrees start from.
 * @param {Workspace} ws
 * @param {HTMLElement} anchor
 */
export const openStartBranchList = (ws, anchor) => void openBranchList(anchor, startListOptions(ws, { side: SIDE.below }));

/**
 * The rows of a workspace's menu; none where the choice isn't offered.
 * @param {Workspace} ws
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function worktreeMenuItems(ws) {
  const now = worksIn(null, ws.agentsWorkIn);
  const workIn = {
    label: WORK_IN_LABEL, icon: ICONS.git,
    submenu: () => [WORKS_IN.folder, WORKS_IN.worktree].map(place => ({
      label: WORKSPACE_WORKS_IN_LABEL[place], picked: place === now, action: () => setWorktreesOn(ws, place === WORKS_IN.worktree),
    })),
  };
  // Worktrees picked in New workspace before the folder was a repository: they can be turned off here.
  if (!offered(ws)) return worktreeSwitchOffered(ws) ? [workIn] : [];
  return [
    workIn,
    ...(worktreesOn(ws) ? [{ label: FROM_LABEL, hint: escapeHtml(ws.worktreesFrom || FOLLOWS), panel: startPanel(ws) }] : []),
    reviewItem(ws),
  ];
}
