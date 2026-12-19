// @ts-check
// Starting the run a new team run's start form describes (js/teamstart.js): the picked tasks and issues, and the goal.

import { saveNow } from './store.js';
import { PAGE } from './protocol.js';
import { showToast, TOAST } from './toasts.js';
import { addTasks, findTask, workspaceList } from './todo.js';
import { askGitHub, gitHubOf, whyNoGitHub } from './github.js';
import { addIssueTask } from './issueimplement.js';
import { startRun, goalOfTask } from './teamstate.js';
import { goalFiles } from './todofiles.js';
import { form, issueRoot } from './teamstartform.js';
import { taken, todoRows } from './teamstartlist.js';
import { relativeTo } from './teamstartadd.js';

/** How long a goal's first line may be as its To do task's title. */
const TITLE_LENGTH = 120;

/**
 * What a run is started with, as it was when Start was pressed: the form may change while GitHub is asked.
 * @typedef {{ ws: Workspace, caption: string, goal: string, team: string, folder: string, branch: string, check: string, keepCheck: boolean, show: boolean,
 *   allowEverything: boolean, picked: string[], issues: number[], files: string[], root: string }} Draft
 */

/**
 * The picked tasks, and the picked issues as To do tasks (each read in full and added to To do first, as an issue's
 * Implement does). A picked task that's gone, done or taken by a run meanwhile stops the start.
 * @param {Draft} draft
 * @param {number} formDraft which draft Start was pressed for
 * @returns {Promise<{ task: TodoTask, owner: string }[]>}
 */
async function pickedTasks(draft, formDraft) {
  // GitHub first: the tasks are looked at after it has answered, as they are then.
  const fromIssues = await issueTasks(draft, formDraft);
  const open = new Set(todoRows(draft.ws).map(row => row.task.id));
  if (draft.picked.some(id => !open.has(id))) throw new Error('a picked task is gone or taken; pick again');
  const busy = taken();
  const stale = fromIssues.find(id => busy.has(id) || findTask(id)?.task.done);
  if (stale) throw new Error(`“${findTask(stale)?.task.text ?? 'An issue'}” is done or has a team on it already`);
  // A task picked, and picked again as its issue, goes in once.
  return [...new Set([...draft.picked, ...fromIssues])].map(id => /** @type {NonNullable<ReturnType<typeof findTask>>} */ (findTask(id)))
    .map(found => ({ task: found.task, owner: found.ref.id }));
}

/**
 * The picked issues' To do tasks, by id: each issue read in full and added to To do, or the task it's linked to already.
 * @param {Draft} draft
 * @param {number} formDraft which draft Start was pressed for: none are added once it's put away
 * @returns {Promise<string[]>}
 */
async function issueTasks(draft, formDraft) {
  if (!draft.issues.length) return [];
  const github = await gitHubOf(draft.root);
  if (!github.available) throw new Error(whyNoGitHub(github));
  const ctx = { root: draft.root, repo: github.repo ?? '', defaultBranch: github.defaultBranch ?? null, branch: null };
  /** @type {import('./github.js').Issue[]} */
  const issues = await Promise.all(draft.issues.map(number => askGitHub(PAGE.githubIssue, { root: draft.root, number })));
  if (formDraft !== form.draft) return [];
  return issues.map(issue => addIssueTask(issue, ctx).task.id);
}

/** Waits until the form's check is its folder's, also when the folder changes meanwhile. */
async function checkOffered() {
  let seen;
  do {
    seen = form.offering;
    await seen;
  } while (seen !== form.offering);
}

/** The draft a start is on its way for: a second press of Start for it is dropped, so one goal makes one run. */
let startingDraft = -1;

/**
 * Starts the run: what was picked and written is its goal; its plan shows in the first picked task (a new one in the
 * workspace's list when nothing was picked), and the other picked tasks go along with it.
 * @param {Workspace} ws
 * @param {(id: string) => void} openRun
 */
export async function start(ws, openRun) {
  const draft = form.draft;
  if (startingDraft === draft) return;
  startingDraft = draft;
  try {
    await form.checking; // a saved goal's issues are still being asked of GitHub: they are in or out before the draft is taken
    await checkOffered(); // and so is the folder's check
    // The form moved on meanwhile (another workspace, another goal): what is in it now is not what Start was pressed for.
    if (draft === form.draft) await startFrom(ws, openRun, draft);
  } finally {
    if (startingDraft === draft) startingDraft = -1;
  }
}

/**
 * @param {Workspace} ws
 * @param {(id: string) => void} openRun
 * @param {number} formDraft the form's draft when Start was pressed
 */
async function startFrom(ws, openRun, formDraft) {
  /** @type {Draft} */
  const draft = { ws, caption: form.caption.trim(), goal: form.goal.trim(), team: form.team, folder: form.folder.trim(), branch: form.branch.trim(), check: form.check.trim(), keepCheck: form.typedCheck, show: form.show,
    allowEverything: form.allowEverything, picked: [...form.picked], issues: [...form.issues.keys()], files: [...form.files], root: issueRoot() };
  if (!draft.goal && !draft.picked.length && !draft.issues.length && !draft.files.length) return showToast({ text: 'Say what the team should build, or pick it below', state: TOAST.failed });
  if (!draft.folder) return showToast({ text: 'Pick the folder it works in', state: TOAST.failed });
  try {
    const run = await startDraft(draft, formDraft);
    // Only while the form is still the one Start was pressed for: a replacement opened meanwhile keeps its words and its page.
    if (formDraft !== form.draft) return;
    if (form.ws === ws.id) form.ws = ''; // the next run's form starts empty
    if (run) openRun(run);
  } catch (e) {
    showToast({ text: `Not started: ${/** @type {Error} */ (e).message}`, state: TOAST.failed });
  }
}

/**
 * Starts the run a draft describes; its id. Nothing, if the draft was put away while GitHub was asked.
 * @param {Draft} draft
 * @param {number} formDraft which draft Start was pressed for
 */
async function startDraft(draft, formDraft) {
  const picked = await pickedTasks(draft, formDraft);
  if (formDraft !== form.draft) return null;
  const goal = [...picked.map(p => goalOfTask(p.task, goalFiles(p.task))), draft.goal].filter(Boolean).join('\n\n');
  // Its caption names it, if you gave one; else the first task, or the goal's first line.
  const title = draft.caption.slice(0, TITLE_LENGTH) || (picked[0]?.task.text ?? (draft.goal.split('\n')[0] || relativeTo(draft.folder, draft.files[0] ?? '')).slice(0, TITLE_LENGTH));
  const [made] = picked.length ? [] : addTasks(workspaceList(draft.ws), [{ text: title, details: draft.goal }]);
  const home = picked[0] ?? { task: { id: made }, owner: draft.ws.id };
  saveNow(); // the host keeps To do lists: it needs these tasks before the plan comes
  return startRun({
    teamId: draft.team, goal, folder: draft.folder, workspace: draft.ws.id, baseBranch: draft.branch, check: draft.check, show: draft.show,
    ...(draft.keepCheck ? { keepCheck: true } : {}),
    ...(draft.allowEverything ? { allowEverything: true } : {}),
    todoTask: home.task.id, todoOwner: home.owner, todoTitle: title, alsoTasks: picked.slice(1).map(p => p.task.id),
    // Only when there are files, or a caption: a start without them is exactly what it always was.
    ...(draft.files.length ? { files: draft.files } : {}),
    ...(draft.caption ? { caption: draft.caption } : {}),
  });
}

