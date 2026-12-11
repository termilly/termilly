// @ts-check
// Save goal on a new team run's start page (js/teamstart.js): what is kept, and what reopening a saved goal leaves out.
// The host keeps the goals (Teams/SavedGoals.cs); this is only the page's side of it, with no screen in it.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { askGitHub, gitHubOf } from './github.js';
import { GITHUB_ISSUE_STATE } from './constants.js';
import { savedFill } from './teamstartadd.js';

/** How long the name offered for a goal may be. */
const NAME_LENGTH = 40;

/**
 * The saved goal a start form makes: its words, files, tasks, issues (as owner/repo#number), team, folder, branch, check
 * and Allow everything.
 * @param {{ goal: string, team: string, folder: string, branch: string, check: string, files: string[], tasks: string[], issues: number[],
 *   allowEverything?: boolean }} form
 * @param {string} name
 * @param {string} id
 * @param {string[]} issues the picked issues as owner/repo#number (issueRefOf)
 * @returns {import('./savedgoals.js').SavedGoal}
 */
export const savedGoalOf = (form, name, id, issues) => ({
  id, name: name.trim(), goal: form.goal, files: [...form.files], tasks: [...form.tasks], issues: [...issues],
  teamId: form.team, folder: form.folder, branch: form.branch, check: form.check, allowEverything: !!form.allowEverything,
});

/** The name offered for a goal: its first line. @param {string} goal */
export const defaultGoalName = goal => (goal.split('\n')[0] ?? '').trim().slice(0, NAME_LENGTH);

/**
 * What reopening a saved goal fills the page with, without the tasks that are done or gone, and how many that was. Its
 * issues come separately (checkSavedIssues): they have to be asked of GitHub.
 * @param {import('./savedgoals.js').SavedGoal} goal
 * @param {Set<string>} openTasks
 * @param {Set<string>} [busyTasks] open tasks a team already has: left out too, but they are not done or gone
 * @returns {{ fill: import('./teamstartform.js').StartFill, left: { tasks: number, busy: number } }}
 */
export function leaveOutGone(goal, openTasks, busyTasks = new Set()) {
  const whole = savedFill(goal);
  const tasks = (whole.tasks ?? []).filter(id => openTasks.has(id));
  const busy = (whole.tasks ?? []).filter(id => !openTasks.has(id) && busyTasks.has(id)).length;
  return { fill: { ...whole, tasks, issues: [] }, left: { tasks: (whole.tasks ?? []).length - tasks.length - busy, busy } };
}

/** Where an issue's page is: owner/repo and number. */
const ISSUE_URL = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/issues\/(\d+)/;

/**
 * What gh says when it asked for an issue that isn't there (deleted, or transferred away), as against a lookup that failed.
 * Only the issue's own answer counts: a 404 for the repository, or "not found" with no issue in it, is what a lost access says too.
 */
const MISSING = /could not resolve to an issue/i;
/** How an issue lookup ended when it gave no issue. */
const LOOKUP = Object.freeze({ gone: 'gone', failed: 'failed' });

/**
 * Whether GitHub answered with the issue that was asked for: a transferred or redirected one comes back as another
 * repository's or another number.
 * @param {{ number: number, url: string }} issue
 * @param {string} repo
 * @param {number} number
 */
export function isIssue(issue, repo, number) {
  const at = ISSUE_URL.exec(issue.url ?? '');
  return issue.number === number && !!at && at[1].toLowerCase() === repo.toLowerCase() && Number(at[2]) === number;
}

/**
 * A picked issue as owner/repo#number, from where the issue itself says it is: never from the folder's repository as
 * GitHub reports it now, which may be another one. Null when the issue doesn't say.
 * @param {{ number: number, url: string }} issue
 */
export function issueRefOf(issue) {
  const at = ISSUE_URL.exec(issue.url ?? '');
  return at && Number(at[2]) === issue.number ? `${at[1]}#${issue.number}` : null;
}

/**
 * A saved issue, asked of GitHub: kept (as the row a chip shows) only when it is in this folder's repository and still open;
 * GONE when GitHub says it isn't, or isn't open; FAILED when the asking itself failed (a timeout, signed out).
 * @param {string} ref owner/repo#number
 * @param {string} root
 * @param {string} repo
 * @returns {Promise<import('./github.js').IssueRow | typeof LOOKUP[keyof typeof LOOKUP]>}
 */
async function openIssue(ref, root, repo) {
  const at = ref.lastIndexOf('#');
  const number = Number(ref.slice(at + 1));
  if (at < 0 || ref.slice(0, at) !== repo || !(number > 0)) return LOOKUP.gone;
  try {
    const issue = await askGitHub(PAGE.githubIssue, { root, number });
    return issue.state === GITHUB_ISSUE_STATE.open && isIssue(issue, repo, number) ? { ...issue, comments: issue.comments.length, updatedAt: '' } : LOOKUP.gone;
  } catch (e) {
    return MISSING.test(/** @type {Error} */ (e).message) ? LOOKUP.gone : LOOKUP.failed;
  }
}

/**
 * The issues of a saved goal that can still be started from, and how many were left out. When GitHub isn't there for the
 * folder nothing can be told: none are added (they would be saved again without their repository), and they are counted
 * as unchecked.
 * @param {string[]} refs owner/repo#number
 * @param {string} root
 * @returns {Promise<{ kept: import('./github.js').IssueRow[], gone: number, unchecked: number }>}
 */
export async function checkSavedIssues(refs, root) {
  const github = await gitHubOf(root);
  if (!github.available) return { kept: [], gone: 0, unchecked: refs.length };
  const found = await Promise.all(refs.map(ref => openIssue(ref, root, github.repo ?? '')));
  const kept = /** @type {import('./github.js').IssueRow[]} */ (found.filter(issue => typeof issue !== 'string'));
  const failed = found.filter(issue => issue === LOOKUP.failed).length;
  return { kept, gone: found.length - kept.length - failed, unchecked: failed };
}

/** @param {number} n @param {string} noun */
const counted = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** The line that says issues were left out because GitHub could not be asked; empty when it could. @param {number} unchecked */
export const uncheckedNote = unchecked => (unchecked ? `Left out, GitHub is not available: ${counted(unchecked, 'issue')}.` : '');

/**
 * The line that says what was left out of a saved goal; empty when nothing was.
 * @param {{ tasks: number, issues: number, busy?: number }} left tasks and issues done or gone, and tasks a team has already
 */
export function goneNote({ tasks, issues, busy = 0 }) {
  const gone = [tasks ? counted(tasks, 'task') : '', issues ? counted(issues, 'issue') : ''].filter(Boolean);
  const sentences = [
    gone.length ? `Left out, as ${tasks + issues === 1 ? 'it is' : 'they are'} done or gone: ${gone.join(', ')}.` : '',
    busy ? `Left out, as a team has ${busy === 1 ? 'it' : 'them'} already: ${counted(busy, 'task')}.` : '',
  ];
  return sentences.filter(Boolean).join(' ');
}

/**
 * Asks the host to keep a goal; resolves once it has written it, or rejects with why not.
 * @param {import('./savedgoals.js').SavedGoal} goal
 */
export async function writeSavedGoal(goal) {
  const { error } = await request(PAGE.savedGoalsSave, { goal });
  if (error) throw new Error(error);
}
