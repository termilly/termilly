// @ts-check
// What Implement's window was opened on (js/implementwindow.js): a To do task, a step of one, a GitHub issue, or several
// tasks or issues; the list it belongs to, the folder and repository the work goes in, and what of it an agent can get.

import { PAGE } from './protocol.js';
import { askGitHub } from './github.js';
import { issueBranch, taskBranch } from './githubtext.js';
import { implementPlace, implementing } from './todoactions.js';
import { teamRunHolding } from './teamstate.js';
import { findIssueTask, nameOf, findTask } from './todo.js';
import { detailLines, statusOf, STATUS_NAME, TASK_STATUS } from './todolist.js';
import { filesWord } from './todofilenames.js';
import { GETS } from './todoplan.js';
import { listFor } from './issueimplement.js';
import { folderName } from './statusgit.js';
import { isOpen } from './teamstartentry.js';
import { STATE_WORD } from './statewords.js';

/** @typedef {import('./todo.js').ListRef} ListRef */
/** @typedef {import('./github.js').Issue} Issue */
/** @typedef {import('./github.js').IssueRow} IssueRow */
/** @typedef {import('./github.js').IssueContext} IssueContext */

/** What's picked, as one is called. */
const NOUN = Object.freeze({ issue: 'issue', task: 'task' });

/**
 * One issue, task or step picked. issue: read in full once it starts, when only its row is known.
 * @typedef {{ title: string, branch: string, number?: number, task?: string, line?: number, by?: import('./implementsetup.js').AgentPick }} SourceItem
 */
/**
 * @typedef {object} Source
 * @property {string} noun one of NOUN
 * @property {string} label where it's from, over the title
 * @property {string} place the repository's or the list's name
 * @property {ListRef} ref
 * @property {string} folder
 * @property {string | null} server
 * @property {boolean} git
 * @property {string} branch the one checked out
 * @property {boolean} [gitHub] whether a pull request can be made; not known until GitHub answers
 * @property {IssueContext | null} issues where its issues are
 * @property {boolean} many
 * @property {SourceItem[]} items
 * @property {{ title: string, number?: number, why: string }[]} out those picked that can't be started
 * @property {[string, string][]} gets what the agent can get besides the text: its key (GETS) and words
 * @property {string} text what the text is called
 */

/** @param {number} n @param {string} one */
const count = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

/** The repository a folder is in: whether it's in one, and the branch it's on. @param {string} folder @param {string | null} server */
async function repositoryAt(folder, server) {
  if (server) return { git: false, branch: '' };
  try {
    const tree = await askGitHub(PAGE.gitviewStatus, { folder });
    return { git: !!tree?.root, branch: tree?.branch ?? '' };
  } catch {
    return { git: false, branch: '' }; // not a repository, or no git here: the agent works in the folder as it is
  }
}

/** Why a task can't be started; '' when it can. @param {TodoTask} task */
const cantStart = task => (implementing(task) ? 'In progress' : teamRunHolding(task) ? 'A team is on it' : statusOf(task) === TASK_STATUS.review ? 'In review' : task.done ? STATUS_NAME[TASK_STATUS.done] : '');

/** @param {TodoTask} task @param {import('./todolist.js').DetailLine} [step] @returns {SourceItem} */
const taskItem = (task, step) => ({ title: step?.text ?? task.text, branch: taskBranch(step?.text ?? task.text), task: task.id, line: step?.at });

/** What a step's agent can get besides it. @param {TodoTask} task @returns {[string, string][]} */
const stepGets = task => [[GETS.more, 'The whole task'], ...filesOf([task])];
/** @param {TodoTask[]} tasks @returns {[string, string][]} */
const filesOf = tasks => {
  const files = tasks.reduce((n, task) => n + (task.files?.length ?? 0), 0);
  return files ? [[GETS.files, filesWord(files)]] : [];
};
/** @param {TodoTask[]} tasks @returns {[string, string][]} */
function tasksGets(tasks) {
  const steps = tasks.reduce((n, task) => n + detailLines(task.details).filter(line => line.sub && !line.done).length, 0);
  return [...(steps ? [/** @type {[string, string]} */ ([GETS.more, count(steps, 'step')])] : []), ...filesOf(tasks)];
}

/**
 * The window's source for tasks of a list, or one step of a task; null when Implement can't run there.
 * @param {ListRef} ref
 * @param {TodoTask[]} tasks
 * @param {import('./todolist.js').DetailLine} [step]
 * @returns {Promise<Source | null>}
 */
export async function sourceOfTasks(ref, tasks, step) {
  const place = implementPlace(ref);
  if (!place) return null;
  const many = tasks.length > 1;
  const open = many ? tasks.filter(task => !cantStart(task)) : tasks;
  const label = step ? `To do, step ${stepNumber(tasks[0], step)} of ${tasks[0].text}` : 'To do';
  return {
    noun: NOUN.task, label, place: nameOf(ref), ref, folder: place.folder, server: place.server, ...await repositoryAt(place.folder, place.server), issues: null, many,
    items: open.map(task => taskItem(task, step)), out: many ? tasks.filter(cantStart).map(task => ({ title: task.text, why: cantStart(task) })) : [],
    // Files stay on this computer: an agent on a host can't reach them.
    gets: (step ? stepGets(tasks[0]) : tasksGets(open)).filter(([key]) => !place.server || key !== GETS.files), text: step ? 'The step' : many ? 'The tasks and their details' : 'The task and its details',
  };
}

/** @param {TodoTask} task @param {import('./todolist.js').DetailLine} step */
const stepNumber = (task, step) => detailLines(task.details).filter(line => line.sub).findIndex(line => line.at === step.at) + 1;

/**
 * The window's source for issues of a repository. One that's in To do already keeps its task.
 * @param {(IssueRow | Issue)[]} issues
 * @param {IssueContext} ctx
 * @returns {Source}
 */
export function sourceOfIssues(issues, ctx) {
  const many = issues.length > 1;
  const linked = (/** @type {{ number: number }} */ issue) => findIssueTask(ctx.repo, issue.number)?.task;
  const why = (/** @type {IssueRow | Issue} */ issue) => {
    const task = linked(issue);
    return isOpen(issue) ? (task ? cantStart(task) : '') : STATE_WORD.closed;
  };
  const open = many ? issues.filter(issue => !why(issue)) : issues;
  const comments = open.reduce((n, issue) => n + (Array.isArray(issue.comments) ? issue.comments.length : issue.comments), 0);
  const ref = (many ? null : findIssueTask(ctx.repo, issues[0].number)?.ref) ?? listFor(ctx.root);
  return {
    noun: NOUN.issue, label: many ? 'GitHub issues' : `GitHub issue #${issues[0].number}`, place: ctx.repo.split('/').at(-1) || folderName(ctx.root), ref,
    folder: ctx.root, server: null, git: true, branch: ctx.branch ?? ctx.defaultBranch ?? '', gitHub: true, issues: ctx, many,
    items: open.map(issue => ({ title: issue.title, number: issue.number, branch: issueBranch(issue), task: linked(issue)?.id })),
    out: many ? issues.filter(why).map(issue => ({ title: issue.title, number: issue.number, why: why(issue) })) : [],
    gets: comments ? [[GETS.more, count(comments, 'comment')]] : [], text: many ? 'The issues’ text' : 'The issue’s text',
  };
}

/** Whether what's picked can still be started, as it is now; why not, else ''. @param {SourceItem} item */
export function gone(item) {
  if (!item.task) return '';
  const task = findTask(item.task)?.task;
  if (!task) return 'It isn’t in To do any more';
  return implementing(task) || teamRunHolding(task) ? 'An agent is already on it' : '';
}
