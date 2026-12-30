// @ts-check
// "Implement with a team" in the right-click menus of a To do task and a GitHub issue (Git window), and "Start team run with
// this file" on a Markdown file (Files, Notepad). Each asks the start page (js/teampage.js) through EVENTS.startRun, in the workspace the thing belongs to, with
// the thing already in the goal.

import { GITHUB_ISSUE_STATE } from './constants.js';
import { IMPLEMENT_LABEL } from './todolist.js';
import { emit, state, EVENTS } from './store.js';
import { TEAM_ICON } from './teamicon.js';
import { ICONS } from './ui.js';
import { fileKind, FILE_KIND } from './fileicons.js';
import { isInside } from './filepaths.js';

export const START_LABEL = 'Implement with a team';
export const START_FILE_LABEL = 'Start team run with this file';

/**
 * The workspace a To do list is in: the owner itself, or the workspace of the terminal that owns it.
 * @param {string | null | undefined} owner
 */
export const workspaceOfOwner = owner => state.workspaces.find(w => w.id === owner)?.id ?? state.tabs.get(owner ?? '')?.wsId ?? state.activeId;

/**
 * The workspace a local file belongs to: the one whose folder holds it (the deepest, when several do), else the one in front.
 * @param {string} path
 */
export function workspaceOfPath(path) {
  const holding = state.workspaces.filter(w => w.cwd && isInside(path, w.cwd)).sort((a, b) => (b.cwd ?? '').length - (a.cwd ?? '').length);
  return holding[0]?.id ?? state.activeId;
}

/** @param {number} count */
const countHint = count => (count > 1 ? String(count) : '');

/** @param {{ state: string }} issue */
export const isOpen = issue => issue.state.toLowerCase() === GITHUB_ISSUE_STATE.open;

/**
 * @param {string} label
 * @param {string | null | undefined} workspace
 * @param {import('./teamstartform.js').StartPrefill} prefill
 * @param {number} [count] how many of what was clicked it takes
 * @returns {import('./popups.js').MenuItem[]}
 */
const startItem = (label, workspace, prefill, count = 1) => !workspace ? [] : [{ label, hint: countHint(count), icon: TEAM_ICON, action: () => emit(EVENTS.startRun, { workspace, prefill }) }];

/**
 * A To do task's entry: the start page with the tasks in the goal. None when there are no tasks; the caller leaves out the
 * done ones, which a run can't take.
 * @param {{ id: string }[]} tasks
 * @param {string | null | undefined} workspace the one the task's list is in
 */
export const taskStartItems = (tasks, workspace) =>
  tasks.length ? startItem(START_LABEL, workspace, { tasks: tasks.map(t => t.id) }, tasks.length) : [];

/**
 * A Markdown file's entry; none for any other file or a page without a file.
 * @param {string | null | undefined} path
 * @param {string | null | undefined} workspace
 */
export const fileStartItems = (path, workspace) =>
  path && fileKind(path) === FILE_KIND.markdown ? startItem(START_FILE_LABEL, workspace, { files: [path] }) : [];

/** @param {import('./github.js').IssueRow[]} issues @param {string} workspace @param {string} root */
const teamItem = (issues, workspace, root) => (issues.length ? startItem(START_LABEL, workspace, { issues, folder: root }, issues.length) : []);

/**
 * An issue row's menu: its GitHub page, Implement on its own or with a team, and a To do task for it (what the issue's own buttons do).
 * @param {import('./github.js').IssueRow} issue
 * @param {string} workspace the repository's
 * @param {string} root the repository's folder: the start page looks the issue's number up there, not in whatever folder it defaults to
 * @param {{ openOnGitHub: (issue: import('./github.js').IssueRow) => void, implement: (issue: import('./github.js').IssueRow) => void, addToTodo: (issue: import('./github.js').IssueRow) => void }} actions
 * @param {import('./github.js').IssueRow[]} [picked] the issues selected with it: Add to To do takes them all, Implement and a
 *   team those still open
 * @returns {import('./popups.js').MenuItem[]}
 */
export const issueMenuItems = (issue, workspace, root, actions, picked = [issue]) => [
  { label: 'Open on GitHub', icon: ICONS.github, action: () => actions.openOnGitHub(issue) },
  ...(isOpen(issue) ? [{ label: IMPLEMENT_LABEL, icon: ICONS.play, hint: countHint(picked.filter(isOpen).length), action: () => actions.implement(issue) }] : []),
  ...teamItem(picked.length > 1 ? picked.filter(isOpen) : picked, workspace, root),
  { label: 'Add to To do', hint: countHint(picked.length), icon: ICONS.todo, action: () => actions.addToTodo(issue) },
];
