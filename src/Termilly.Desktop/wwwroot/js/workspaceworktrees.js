// @ts-check
// A workspace's say on worktrees (rules: js/worksinrules.js): whether its new agents each get a worktree of their own
// (js/worktreeopen.js makes it as the terminal opens) and the branch those start from. Set in New workspace, changed
// from the workspace's menu; a mark on its row in the list says it is on. Offered for a workspace whose folder is a
// repository on this computer; one that picked worktrees before its folder was a repository can turn them off.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { persist, emit, installedAgents, EVENTS } from './store.js';
import { agentKind } from './agentkinds.js';
import { WORKER_AGENTS } from './workerrules.js';
import { ICONS, escapeHtml } from './ui.js';
import { showMenu } from './popups.js';
import { showToast } from './toasts.js';
import { repoOf } from './gitstatus.js';
import { WORKS_IN, WORKSPACE_WORKS_IN_LABEL, worksIn } from './worksinrules.js';
import { CHECKED_OUT, SOURCE, startChoices } from './newworkspacerules.js';

const WORK_IN_LABEL = 'Agents work in';
const FROM_LABEL = 'Worktrees start from';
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
  return `<span class="wt-mark ws-wt" title="${escapeHtml(`New agents here get a worktree of their own, from ${ws.worktreesFrom || FOLLOWS.toLowerCase()}`)}">${ICONS.gitMark}</span>`;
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
 * Asks which branch a workspace's worktrees start from: the one checked out, or one of the repository's.
 * @param {Workspace} ws
 * @param {import('./popups.js').Anchor} at
 */
async function pickStart(ws, at) {
  const found = await request(PAGE.repoFolder, { folder: ws.cwd });
  if (!found.ok || !found.isRepo) return void showToast({ text: 'The workspace’s folder is not a git repository.' });
  const now = ws.worktreesFrom || CHECKED_OUT;
  showMenu([{ label: FROM_LABEL, heading: true }, ...startChoices({ source: SOURCE.folder, current: found.current, branches: found.branches }).map(([value, label]) => ({
    label, picked: value === now, action: () => set(ws, { worktreesFrom: value || null }),
  }))], at);
}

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

/**
 * The rows of a workspace's menu; none where the choice isn't offered.
 * @param {Workspace} ws
 * @param {import('./popups.js').Anchor} at where the menu opened: the branches open there
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function worktreeMenuItems(ws, at) {
  const now = worksIn(null, ws.agentsWorkIn);
  const workIn = {
    label: WORK_IN_LABEL, icon: ICONS.git,
    submenu: () => [WORKS_IN.folder, WORKS_IN.worktree].map(place => ({
      label: WORKSPACE_WORKS_IN_LABEL[place], picked: place === now, action: () => set(ws, { agentsWorkIn: place === WORKS_IN.worktree ? place : undefined }),
    })),
  };
  // Worktrees picked in New workspace before the folder was a repository: they can be turned off here.
  if (!offered(ws)) return worktreesOn(ws) && local(ws) ? [workIn] : [];
  return [
    workIn,
    ...(worktreesOn(ws) ? [{ label: FROM_LABEL, hint: escapeHtml(ws.worktreesFrom || FOLLOWS), action: () => pickStart(ws, at) }] : []),
    reviewItem(ws),
  ];
}
