// @ts-check
// Starting a run in a workspace (the team page with no run on it, js/teampage.js): what the team should build, written
// or picked from that workspace's To do lists and its folder's GitHub issues (several make one run), which team, the
// folder, the branch and the check that must pass before a task is accepted. A goal only written becomes a To do task too,
// so every run has one home, its plan shown there as steps.

import { state, tabsOf, tabTitle, lastFolderOf, saveNow, emit, EVENTS } from './store.js';
import { PAGE } from './protocol.js';
import { escapeHtml, cssColor, ICONS } from './ui.js';
import { dropdown } from './popups.js';
import { showToast, TOAST } from './toasts.js';
import { addTasks, findTask, listOf, terminalList, workspaceList } from './todo.js';
import { repoOf } from './gitstatus.js';
import { askGitHub, gitHubOf, whyNoGitHub } from './github.js';
import { addIssueTask } from './issueimplement.js';
import { teams, liveRuns, startRun, goalOfTask } from './teamstate.js';
import { iconHtml, TEAM_ICON } from './teamviews.js';
import { loadPickIssues, forgetPickIssues, pickIssues } from './teampick.js';
import { SECTION } from './settings/page.js';

/** How long a goal's first line may be as its To do task's title. */
const TITLE_LENGTH = 120;
/** The start form's fields, by their data-tm-field. */
const FIELD = Object.freeze({ folder: 'folder', branch: 'branch', check: 'check', show: 'show', search: 'search' });
/** Where a run's work comes from: To do tasks and issues are picked on the page, files and a saved goal come in prefilled. */
export const START_SOURCE = Object.freeze({ todo: 'todo', issues: 'issues', files: 'files', saved: 'saved' });
/** What a click on the start page asks for, by its data-tm-start. */
const ACT = Object.freeze({ start: 'start', editTeams: 'editTeams', unpick: 'unpick' });

/**
 * What the start form keeps while the page redraws: the workspace it's for, what was typed and picked.
 * picked: To do tasks by id; issues: GitHub issues by number, added to To do when the run starts.
 */
const form = {
  ws: '', goal: '', team: '', folder: '', branch: '', check: '', show: false,
  /** @type {string} */ source: START_SOURCE.todo,
  search: '',
  /** @type {Set<string>} */ picked: new Set(),
  /** @type {Map<number, import('./github.js').IssueRow>} */ issues: new Map(),
  /** Markdown files, by path: read when the run starts. @type {string[]} */ files: [],
};

/**
 * The folder a run starts in by default: the workspace's focused terminal's, else the workspace's own.
 * @param {Workspace} ws
 */
function folderOf(ws) {
  const tab = ws.focusId ? state.tabs.get(ws.focusId) : null;
  return (tab ? lastFolderOf(tab) : null) ?? ws.cwd ?? '';
}

/**
 * Begins a new run's form for a workspace: another workspace than last time starts it empty.
 * @param {Workspace} ws
 */
export function beginStart(ws) {
  if (form.ws === ws.id) return;
  Object.assign(form, { ws: ws.id, goal: '', folder: folderOf(ws), branch: '', check: '', search: '', source: START_SOURCE.todo });
  form.picked.clear();
  form.issues.clear();
  form.files = [];
}

/**
 * What a way in fills the start page with: each field is optional; a saved goal fills what the others leave out.
 * @typedef {{ goal?: string, team?: string, folder?: string, branch?: string, check?: string, tasks?: string[], files?: string[],
 *   issues?: import('./github.js').IssueRow[] }} StartFill
 * @typedef {StartFill & { saved?: StartFill }} StartPrefill
 */

/**
 * Opens the start page's form for a workspace. With a prefill the form starts over and takes it; with none it stays as it
 * was when it's the same workspace's.
 * @param {string} wsId
 * @param {StartPrefill} [prefill]
 */
export function openStart(wsId, prefill) {
  const ws = state.workspaces.find(w => w.id === wsId);
  if (!ws) return;
  if (!prefill) return beginStart(ws);
  form.ws = '';
  beginStart(ws);
  const { saved, ...own } = prefill;
  const fill = { ...saved, ...own };
  // The team and the terminals switch are the draft's too: an unrelated earlier one must not carry over.
  Object.assign(form, { goal: fill.goal ?? '', branch: fill.branch ?? '', check: fill.check ?? '', team: fill.team ?? '', show: false });
  if (fill.folder) form.folder = fill.folder;
  for (const id of fill.tasks ?? []) form.picked.add(id);
  for (const issue of fill.issues ?? []) form.issues.set(issue.number, issue);
  form.files = [...(fill.files ?? [])];
}

/** What the form holds now, as plain values. */
export const startFormOf = () => ({ ws: form.ws, goal: form.goal, team: form.team, folder: form.folder, branch: form.branch, check: form.check, show: form.show,
  files: [...form.files], tasks: [...form.picked], issues: [...form.issues.keys()] });

/** To do tasks a run that isn't done already has: they can't be picked again. */
const taken = () => new Set(liveRuns().flatMap(r => [...(r.todo ? [r.todo.task] : []), ...r.alsoTodo]));

/**
 * The workspace's open To do tasks that no run has: its own list's, then each of its terminals'.
 * @param {Workspace} ws
 * @returns {{ task: TodoTask, from: string }[]}
 */
function todoRows(ws) {
  const busy = taken();
  const open = (/** @type {import('./todo.js').ListRef} */ ref, /** @type {string} */ from) =>
    (listOf(ref)?.tasks ?? []).filter(t => !t.done && !busy.has(t.id)).map(task => ({ task, from }));
  return [...open(workspaceList(ws), ''), ...tabsOf(ws).flatMap(tab => open(terminalList(tab), tabTitle(tab)))];
}

/** Whether a row's words have what's searched for. @param {string} text */
const matches = text => !form.search.trim() || text.toLowerCase().includes(form.search.trim().toLowerCase());

/** A row to tick. @param {{ id: string, on: boolean, title: string, sub: string, kind: string }} row */
const pickRow = ({ id, on, title, sub, kind }) => `<button class="tm-pick${on ? ' on' : ''}" role="checkbox" aria-checked="${on}" data-tm-pick="${kind}" data-id="${escapeHtml(id)}">
    <span class="tm-pick-box">${on ? ICONS.tick : ''}</span><span class="tm-pick-text"><span class="tm-pick-title">${escapeHtml(title)}</span>${sub ? `<span class="tm-pick-sub">${escapeHtml(sub)}</span>` : ''}</span></button>`;

/** @param {Workspace} ws */
function todoListHtml(ws) {
  const rows = todoRows(ws).filter(r => matches(`${r.task.text} ${r.task.details ?? ''}`));
  if (!rows.length) return `<div class="tm-pick-none">${form.search.trim() ? 'No task matches the search.' : 'No open tasks in this workspace.'}</div>`;
  return rows.map(({ task, from }) => pickRow({
    id: task.id, on: form.picked.has(task.id), title: task.text, kind: START_SOURCE.todo,
    sub: [from, (task.details ?? '').split('\n').find(l => l.trim()) ?? ''].filter(Boolean).join(' · '),
  })).join('');
}

function issueListHtml() {
  if (pickIssues.error) return `<div class="tm-pick-none">${escapeHtml(pickIssues.error)}</div>`;
  if (!pickIssues.loaded) return '<div class="tm-pick-none">Loading</div>';
  if (!pickIssues.list.length) return `<div class="tm-pick-none">${form.search.trim() ? 'No issue matches the search.' : 'No open issues.'}</div>`;
  return pickIssues.list.map(issue => pickRow({
    id: String(issue.number), on: form.issues.has(issue.number), title: `#${issue.number} ${issue.title}`, kind: START_SOURCE.issues,
    sub: issue.labels.map(l => l.name).join(', '),
  })).join('');
}

/** What's picked, as chips over the goal: a click takes one out. */
function chipsHtml() {
  const chip = (/** @type {string} */ kind, /** @type {string} */ id, /** @type {string} */ text) =>
    `<button class="tm-goal-chip" data-tm-start="${ACT.unpick}" data-kind="${kind}" data-id="${escapeHtml(id)}" title="Take it out">${iconHtml(kind === START_SOURCE.todo ? ICONS.todo : ICONS.git)}<span>${escapeHtml(text)}</span>${iconHtml(ICONS.close)}</button>`;
  const tasks = [...form.picked].map(id => findTask(id)?.task).filter(t => !!t).map(t => chip(START_SOURCE.todo, /** @type {TodoTask} */ (t).id, /** @type {TodoTask} */ (t).text));
  const issues = [...form.issues.values()].map(i => chip(START_SOURCE.issues, String(i.number), `#${i.number} ${i.title}`));
  return `${tasks.join('')}${issues.join('')}`;
}

/** How many tasks and issues are picked, in words; nothing when none are. */
const pickedWord = () => (form.picked.size + form.issues.size ? `${form.picked.size + form.issues.size} picked` : '');

/** A field in the goal's bar: an icon and what it holds. @param {string} field @param {string} icon @param {string} value @param {string} hint @param {string} title */
const pill = (field, icon, value, hint, title) => `<label class="tm-pill${field === FIELD.folder ? ' wide' : ''}" title="${title}">${iconHtml(icon)}<input data-tm-field="${field}" value="${escapeHtml(value)}" placeholder="${hint}" spellcheck="false" aria-label="${title}"></label>`;

/**
 * The page's bar for a new run.
 * @param {Workspace} ws
 */
export const startTopHtml = ws => `<div class="tm-bar-row"><span class="title-icon">${TEAM_ICON}</span><span class="files-title">New team run</span>
  <span class="tm-meta"><span class="tm-keep"><i class="tm-ws-dot" style="background:${cssColor(ws.color)}"></i>${escapeHtml(ws.name)}</span></span></div>`;

/**
 * Draws the start page in `main`.
 * @param {HTMLElement} main
 * @param {Workspace} ws
 */
export function drawStart(main, ws) {
  beginStart(ws);
  const open = new Set(todoRows(ws).map(row => row.task.id));
  for (const id of [...form.picked].filter(picked => !open.has(picked))) form.picked.delete(id);
  form.team = teams.list.some(t => t.id === form.team) ? form.team : teams.list[0]?.id ?? '';
  const count = form.picked.size + form.issues.size;
  const tab = (/** @type {string} */ source, /** @type {string} */ icon, /** @type {string} */ label) => `<button data-tm-source="${source}" class="${form.source === source ? 'on' : ''}">${iconHtml(icon)}${label}</button>`;
  main.innerHTML = `<div class="tm-start">
    <h2>What should the team build in <span class="tm-ws-name"><i class="tm-ws-dot" style="background:${cssColor(ws.color)}"></i>${escapeHtml(ws.name)}</span>?</h2>
    <p class="tm-sub">Write a goal, or pick from this workspace's To do and its GitHub issues. Nothing changes before you approve the plan.</p>
    <div class="tm-composer"><div class="tm-goal-chips">${chipsHtml()}</div><textarea class="tm-goal-box" rows="3" placeholder="${count ? 'Add anything the team should know' : 'The goal, and how to tell it\'s done'}">${escapeHtml(form.goal)}</textarea>
      <div class="tm-bar"><select class="field tm-team-pick" aria-label="Team">${teams.list.map(t => `<option value="${escapeHtml(t.id)}"${t.id === form.team ? ' selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}</select>
        <button class="pane-btn" data-tm-start="${ACT.editTeams}" title="Edit teams">${ICONS.rename}</button>
        ${pill(FIELD.folder, ICONS.folder, form.folder, 'Folder', 'Folder')}${pill(FIELD.branch, ICONS.git, form.branch, 'Its current branch', 'From branch')}${pill(FIELD.check, ICONS.tick, form.check, 'npm test', 'Check before accepting')}
        <button class="btn primary tm-start-button" data-tm-start="${ACT.start}">Start</button></div></div>
    <div class="tm-picker"><div class="tm-picker-head"><span class="seg">${tab(START_SOURCE.todo, ICONS.todo, 'To do')}${tab(START_SOURCE.issues, ICONS.git, 'GitHub issues')}</span>
        <label class="tm-pick-search">${iconHtml(ICONS.search)}<input class="field" data-tm-field="${FIELD.search}" value="${escapeHtml(form.search)}" placeholder="${form.source === START_SOURCE.todo ? 'Search To do' : 'Search issues'}" spellcheck="false"></label>
        <span class="tm-pick-count">${pickedWord()}</span></div>
      <div class="tm-pick-list">${form.source === START_SOURCE.todo ? todoListHtml(ws) : issueListHtml()}</div></div>
    <button class="tm-check-line" role="switch" aria-checked="${form.show}" data-tm-field="${FIELD.show}"><span class="switch"><span></span></span>Show the members' terminals from the start</button></div>`;
  dropdown(/** @type {HTMLSelectElement} */ (main.querySelector('.tm-team-pick')));
}

/** The repository the picked folder is in, for its issues: its root when it's been looked at, else the folder. */
const issueRoot = () => repoOf(form.folder.trim())?.root ?? form.folder.trim();

/**
 * Loads the folder's open issues that match the search, then draws them.
 * @param {() => void} redraw
 */
function showIssues(redraw) {
  loadPickIssues(issueRoot(), form.search).then(fresh => { if (fresh) redraw(); });
}

/**
 * Keeps what's typed in the start form as it changes.
 * @param {HTMLElement} target
 * @param {() => void} redrawList draws the picker's list again: the search changed
 */
export function inputStart(target, redrawList) {
  if (target.classList.contains('tm-goal-box')) form.goal = /** @type {HTMLTextAreaElement} */ (target).value;
  else if (target.classList.contains('tm-team-pick')) form.team = /** @type {HTMLSelectElement} */ (target).value;
  const field = target.dataset.tmField;
  const was = form.folder;
  if (field === FIELD.folder || field === FIELD.branch || field === FIELD.check) form[field] = /** @type {HTMLInputElement} */ (target).value;
  // Only when it's another folder: leaving the field says it changed too, with nothing typed.
  if (field === FIELD.folder && form.folder.trim() !== was.trim()) folderChanged(redrawList);
  if (field !== FIELD.search) return;
  form.search = /** @type {HTMLInputElement} */ (target).value;
  if (form.source === START_SOURCE.issues) showIssues(redrawList);
  else redrawList();
}

/**
 * The folder was typed over: issues picked from the repository it was in are no longer picked, and the list shows the
 * new folder's. Only the list and what's picked are drawn again, so the folder keeps its caret.
 * @param {() => void} redrawList
 */
function folderChanged(redrawList) {
  form.issues.clear();
  forgetPickIssues();
  if (form.source === START_SOURCE.issues) showIssues(redrawList);
  redrawList();
}

/**
 * Draws only the picker's list and what's picked again, so the field being typed in keeps its caret.
 * @param {HTMLElement} main
 * @param {Workspace} ws
 */
export function drawPickList(main, ws) {
  const put = (/** @type {string} */ selector, /** @type {string} */ html) => {
    const el = main.querySelector(selector);
    if (el) el.innerHTML = html;
  };
  put('.tm-pick-list', form.source === START_SOURCE.todo ? todoListHtml(ws) : issueListHtml());
  put('.tm-goal-chips', chipsHtml());
  put('.tm-pick-count', pickedWord());
}

/**
 * Ticks or unticks a row.
 * @param {string} kind
 * @param {string} id
 */
function toggle(kind, id) {
  if (kind === START_SOURCE.todo) {
    if (!form.picked.delete(id)) form.picked.add(id);
    return;
  }
  const issue = pickIssues.list.find(i => String(i.number) === id);
  if (!form.issues.delete(Number(id)) && issue) form.issues.set(issue.number, issue);
}

/**
 * A click on the start page: a row ticked, the source switched, Edit teams, or Start.
 * @param {HTMLElement} target
 * @param {{ redraw: () => void, openRun: (id: string) => void, ws: Workspace }} then
 */
export function clickStart(target, then) {
  const row = /** @type {HTMLElement | null} */ (target.closest('[data-tm-pick]'));
  const source = /** @type {HTMLElement | null} */ (target.closest('[data-tm-source]'))?.dataset.tmSource;
  const act = /** @type {HTMLElement | null} */ (target.closest('[data-tm-start]'));
  if (row) toggle(row.dataset.tmPick ?? '', row.dataset.id ?? '');
  else if (source) {
    form.source = source;
    form.search = '';
    if (source === START_SOURCE.issues) showIssues(then.redraw);
  } else if (target.closest(`[data-tm-field="${FIELD.show}"]`)) form.show = !form.show;
  else if (act?.dataset.tmStart === ACT.unpick) toggleOut(act.dataset.kind ?? '', act.dataset.id ?? '');
  else if (act?.dataset.tmStart === ACT.editTeams) return emit(EVENTS.openSettings, SECTION.teams);
  else if (act?.dataset.tmStart === ACT.start) return void start(then.ws, then.openRun);
  else return;
  then.redraw();
}

/** Takes a picked task or issue out. @param {string} kind @param {string} id */
function toggleOut(kind, id) {
  if (kind === START_SOURCE.todo) form.picked.delete(id);
  else form.issues.delete(Number(id));
}

/**
 * What a run is started with, as it was when Start was pressed: the form may change while GitHub is asked.
 * @typedef {{ ws: Workspace, goal: string, team: string, folder: string, branch: string, check: string, show: boolean,
 *   picked: string[], issues: number[], root: string }} Draft
 */

/**
 * The picked tasks, and the picked issues as To do tasks (each read in full and added to To do first, as an issue's
 * Implement does). A picked task that's gone, done or taken by a run meanwhile stops the start.
 * @param {Draft} draft
 * @returns {Promise<{ task: TodoTask, owner: string }[]>}
 */
async function pickedTasks(draft) {
  // GitHub first: the tasks are looked at after it has answered, as they are then.
  const fromIssues = await issueTasks(draft);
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
 * @returns {Promise<string[]>}
 */
async function issueTasks(draft) {
  if (!draft.issues.length) return [];
  const github = await gitHubOf(draft.root);
  if (!github.available) throw new Error(whyNoGitHub(github));
  const ctx = { root: draft.root, repo: github.repo ?? '', defaultBranch: github.defaultBranch ?? null, branch: null };
  /** @type {import('./github.js').Issue[]} */
  const issues = await Promise.all(draft.issues.map(number => askGitHub(PAGE.githubIssue, { root: draft.root, number })));
  return issues.map(issue => addIssueTask(issue, ctx).task.id);
}

/** A start on its way: a second press of Start waits for it, so one goal makes one run. */
let starting = false;

/**
 * Starts the run: what was picked and written is its goal; its plan shows in the first picked task (a new one in the
 * workspace's list when nothing was picked), and the other picked tasks go along with it.
 * @param {Workspace} ws
 * @param {(id: string) => void} openRun
 */
async function start(ws, openRun) {
  /** @type {Draft} */
  const draft = { ws, goal: form.goal.trim(), team: form.team, folder: form.folder.trim(), branch: form.branch.trim(), check: form.check.trim(), show: form.show,
    picked: [...form.picked], issues: [...form.issues.keys()], root: issueRoot() };
  if (starting) return;
  if (!draft.goal && !draft.picked.length && !draft.issues.length) return showToast({ text: 'Say what the team should build, or pick it below', state: TOAST.failed });
  if (!draft.folder) return showToast({ text: 'Pick the folder it works in', state: TOAST.failed });
  starting = true;
  try {
    const run = await startDraft(draft);
    if (form.ws === ws.id) form.ws = ''; // the next run's form starts empty
    if (run) openRun(run);
  } catch (e) {
    showToast({ text: `Not started: ${/** @type {Error} */ (e).message}`, state: TOAST.failed });
  } finally {
    starting = false;
  }
}

/**
 * Starts the run a draft describes; its id.
 * @param {Draft} draft
 */
async function startDraft(draft) {
  const picked = await pickedTasks(draft);
  const goal = [...picked.map(p => goalOfTask(p.task)), draft.goal].filter(Boolean).join('\n\n');
  const title = picked[0]?.task.text ?? draft.goal.split('\n')[0].slice(0, TITLE_LENGTH);
  const [made] = picked.length ? [] : addTasks(workspaceList(draft.ws), [{ text: title, details: draft.goal }]);
  const home = picked[0] ?? { task: { id: made }, owner: draft.ws.id };
  saveNow(); // the host keeps To do lists: it needs these tasks before the plan comes
  return startRun({
    teamId: draft.team, goal, folder: draft.folder, workspace: draft.ws.id, baseBranch: draft.branch, check: draft.check, show: draft.show,
    todoTask: home.task.id, todoOwner: home.owner, todoTitle: title, alsoTasks: picked.slice(1).map(p => p.task.id),
  });
}
