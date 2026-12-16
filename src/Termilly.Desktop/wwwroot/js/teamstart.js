// @ts-check
// Starting a run in a workspace (the team page with no run on it, js/teampage.js): what the team should build, written
// or picked from that workspace's To do lists and its folder's GitHub issues (several make one run), which team, the
// folder, the branch and the check that must pass before a task is accepted. A goal only written becomes a To do task too,
// so every run has one home, its plan shown there as steps.

import { emit, on, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { dropdown, isOpen } from './popups.js';
import { findTask } from './todo.js';
import { teams } from './teamstate.js';
import { iconHtml, TEAM_ICON } from './teamviews.js';
import { loadPickIssues, forgetPickIssues, pickIssues } from './teampick.js';
import { SECTION } from './settings/page.js';
import { savedGoals, loadSavedGoals } from './savedgoals.js';
import { addMenuItems, ADD_KIND, FILE_CHIP_KIND, fileChipHtml, teamLineHtml } from './teamstartadd.js';
import { pickMarkdown, readMarkdown, readDropped } from './teamstartfiles.js';
import { form, issueRoot, beginStart, openStart as openForm, startFormOf, START_SOURCE, draftName, discardDraft } from './teamstartform.js';
import { todoListHtml, issueListHtml, todoRows, taken } from './teamstartlist.js';
import { start } from './teamstartrun.js';
import { offerCheck, typeCheck } from './teamstartcheck.js';
import { openSavePopover } from './teamstartsavepop.js';
import { leaveOutGone, goneNote, uncheckedNote, checkSavedIssues } from './teamstartsave.js';

export { beginStart, startFormOf, START_SOURCE };

/**
 * Opens the form for a workspace (js/teamstartform.js); a prefill's Markdown files are counted by the host, and redraw runs
 * when their lines are known. Files that are gone stay: the run's start puts a note in the goal for them.
 * @param {string} wsId
 * @param {import('./teamstartform.js').StartPrefill} [prefill]
 * @param {() => void} [redraw]
 */
export function openStart(wsId, prefill, redraw = () => {}) {
  openForm(wsId, prefill);
  if (!prefill || !form.files.length) return;
  const draft = form.draft;
  void readMarkdown(form.files).then(files => {
    if (draft !== form.draft) return;
    for (const { path, lines } of files) if (form.files.includes(path)) form.lines.set(path, lines);
    if (files.length) drawNow(redraw);
  });
}

/** What redraws the Add menu's open pick list; set while it's open (js/teamstartpick.js). @type {(() => void) | null} */
let listOpen = null;
/** @param {(() => void) | null} redraw */
export const onPickListChanged = redraw => { listOpen = redraw; };
/** The list that drew with `redraw` closed: a newer list opened meanwhile keeps its own. @param {() => void} redraw */
export const pickListClosed = redraw => { if (listOpen === redraw) listOpen = null; };

/**
 * Draws what an answer from the host changed: in place while the pick list is open (drawing the page would replace the Add
 * button it hangs from), else the page.
 * @param {() => void} redraw
 */
const drawNow = redraw => (listOpen ? listOpen() : redraw());

/** The start form's fields, by their data-tm-field. */
const FIELD = Object.freeze({ folder: 'folder', branch: 'branch', check: 'check', show: 'show', allowEverything: 'allowEverything', search: 'search', caption: 'caption' });
/** Under the Allow everything switch: what it does, and what still waits for you. */
const ALLOW_EVERYTHING_HINT = 'Members run every command without asking. You still approve the plan and the end.';
/** The team picker's last row: the teams' page in Settings. */
const MANAGE_TEAMS = 'Manage teams';
const manageTeams = () => emit(EVENTS.openSettings, SECTION.teams);
/** What a click on the start page asks for, by its data-tm-start. */
const ACT = Object.freeze({ start: 'start', unpick: 'unpick', add: 'add', save: 'save', cancel: 'cancel' });
/** The Add button in the goal's bar. */
const ADD_BUTTON = '.tm-add-button';
/** Said in the Saved goal menu until the host has sent the goals. */
const LOADING = 'Loading';
/** Said in the Add menu when nothing is saved yet. */
const NO_SAVED_GOALS = 'No saved goals';

/** What's picked, as chips over the goal: a click takes one out. */
function chipsHtml() {
  const chip = (/** @type {string} */ kind, /** @type {string} */ id, /** @type {string} */ text) =>
    `<button class="tm-goal-chip" data-tm-start="${ACT.unpick}" data-kind="${kind}" data-id="${escapeHtml(id)}" title="Take it out">${iconHtml(kind === START_SOURCE.todo ? ICONS.todoSmall : ICONS.git)}<span>${escapeHtml(text)}</span>${iconHtml(ICONS.close)}</button>`;
  const tasks = [...form.picked].map(id => findTask(id)?.task).filter(t => !!t).map(t => chip(START_SOURCE.todo, /** @type {TodoTask} */ (t).id, /** @type {TodoTask} */ (t).text));
  const issues = [...form.issues.values()].map(i => chip(START_SOURCE.issues, String(i.number), `#${i.number} ${i.title}`));
  const files = form.files.map(path => fileChipHtml(path, form.folder, form.lines.get(path)));
  return `${files.join('')}${tasks.join('')}${issues.join('')}`;
}

/** A field in the goal's bar: an icon and what it holds. @param {string} field @param {string} icon @param {string} value @param {string} hint @param {string} title */
const pill = (field, icon, value, hint, title) => `<label class="tm-pill${field === FIELD.folder ? ' wide' : ''}" title="${title}">${iconHtml(icon)}<input data-tm-field="${field}" value="${escapeHtml(value)}" placeholder="${hint}" spellcheck="false" aria-label="${title}"></label>`;

/** The page's bar for a new run: the run's name. The goal's heading under it names the workspace. */
export const startTopHtml = () => `<div class="tm-bar-row"><span class="title-icon">${TEAM_ICON}</span><input class="files-title tm-caption" data-tm-field="${FIELD.caption}" data-draft="${form.draft}" value="${escapeHtml(form.caption)}" placeholder="New team run" aria-label="Run name" title="What the run is called in the sidebar" spellcheck="false"><span class="files-tools tm-head-tools"><button class="pane-btn" data-tm-start="${ACT.cancel}" title="Cancel" aria-label="Cancel">${ICONS.closeWindow}</button></span></div>`;

/**
 * Draws the page's bar for a new run; for the same draft its caption field stays as it is, so a redraw (a GitHub answer
 * coming in) never takes it from under the caret.
 * @param {HTMLElement} top
 */
export function drawStartTop(top) {
  const caption = /** @type {HTMLInputElement | null} */ (top.querySelector('.tm-caption'));
  if (caption?.dataset.draft !== String(form.draft)) {
    top.innerHTML = startTopHtml();
    return;
  }
  if (caption !== caption.ownerDocument.activeElement) caption.value = form.caption;
}

/**
 * What the Add menu's To do task and GitHub issue open in its place: the search and the list of the kind added.
 * @param {Workspace} ws
 */
export const pickListHtml = ws => (form.source === START_SOURCE.todo ? todoListHtml(ws) : issueListHtml());

/** The Add menu's pick list: the search, then the list. @param {Workspace} ws */
export const pickPanelHtml = ws => `<div class="tm-picker-head"><label class="tm-pick-search">${iconHtml(ICONS.search)}<input class="field" data-tm-field="${FIELD.search}" value="${escapeHtml(form.search)}" placeholder="${form.source === START_SOURCE.todo ? 'Search To do' : 'Search issues'}" spellcheck="false"></label></div>
  <div class="tm-pick-list">${pickListHtml(ws)}</div>`;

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
  const count = form.picked.size + form.issues.size + form.files.length;
  // The Add button is kept through a redraw (the teams changing, say): its menu or pick list hangs from it, outside the page.
  const add = main.querySelector(ADD_BUTTON);
  main.innerHTML = `<div class="tm-start">
    <h2>What should the team build in ${escapeHtml(ws.name)}?</h2>
    <p class="tm-sub">Write the goal, or add a Markdown file, To do tasks, GitHub issues or a saved goal. Nothing changes before you approve the plan.</p>
    ${form.note ? `<div class="tm-note">${escapeHtml(form.note)}</div>` : ''}
    <div class="tm-composer"><div class="tm-goal-chips">${chipsHtml()}</div><textarea class="tm-goal-box" rows="3" placeholder="${count ? 'Add anything the team should know' : 'The goal, and how to tell it\'s done'}">${escapeHtml(form.goal)}</textarea>
      <div class="tm-bar"><button class="btn ${ADD_BUTTON.slice(1)}" data-tm-start="${ACT.add}">${iconHtml(ICONS.plus)}Add</button><select class="field tm-team-pick" aria-label="Team">${teams.list.map(t => `<option value="${escapeHtml(t.id)}"${t.id === form.team ? ' selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}</select>
        ${pill(FIELD.folder, ICONS.folder, form.folder, 'Folder', 'Folder')}${pill(FIELD.branch, ICONS.git, form.branch, 'Its current branch', 'From branch')}${pill(FIELD.check, ICONS.tick, form.check, 'No check', 'Check before accepting')}
        <button class="btn tm-cancel-button" data-tm-start="${ACT.cancel}">Cancel</button><button class="btn tm-save-button" data-tm-start="${ACT.save}" title="Save as a goal to start again later">${iconHtml(ICONS.star)}Save goal</button><button class="btn primary tm-start-button" data-tm-start="${ACT.start}">Start</button></div></div>
    <div class="tm-team-line-slot">${teamLineHtml(teams.list.find(t => t.id === form.team))}</div>
    <button class="tm-check-line" role="switch" aria-checked="${form.show}" data-tm-field="${FIELD.show}"><span class="switch"><span></span></span>Show the members' terminals from the start</button>
    <button class="tm-check-line" role="switch" aria-checked="${form.allowEverything}" data-tm-field="${FIELD.allowEverything}"><span class="switch"><span></span></span>Allow everything<span class="tm-check-hint">${ALLOW_EVERYTHING_HINT}</span></button></div>`;
  if (add) main.querySelector(ADD_BUTTON)?.replaceWith(add);
  dropdown(/** @type {HTMLSelectElement} */ (main.querySelector('.tm-team-pick')), undefined, [{ label: MANAGE_TEAMS, action: manageTeams }]);
  offerCheck(() => showCheck(main));
}

/** Puts the form's check in its field, unless it's there already. @param {HTMLElement} main */
function showCheck(main) {
  const field = /** @type {HTMLInputElement | null} */ (main.querySelector(`[data-tm-field="${FIELD.check}"]`));
  if (field && field.value !== form.check) field.value = form.check;
}


/**
 * Loads the folder's open issues that match the search, then draws them.
 * @param {() => void} redraw
 */
function showIssues(redraw) {
  loadPickIssues(issueRoot(), form.search).then(fresh => {
    if (!fresh) return;
    drawNow(redraw);
  });
}

/**
 * Keeps what's typed in the start form as it changes.
 * @param {HTMLElement} target
 * @param {() => void} redrawList draws the picker's list again: the search changed
 */
export function inputStart(target, redrawList) {
  const named = draftName();
  inputFields(target, redrawList);
  // Its row in the sidebar is named by the caption, else the goal's first words.
  if (draftName() !== named) emit(EVENTS.teamPage);
}

/**
 * Keeps what was typed or picked in the form.
 * @param {HTMLElement} target
 * @param {() => void} redrawList
 */
function inputFields(target, redrawList) {
  if (target.classList.contains('tm-goal-box')) form.goal = /** @type {HTMLTextAreaElement} */ (target).value;
  else if (target.classList.contains('tm-team-pick')) {
    form.team = /** @type {HTMLSelectElement} */ (target).value;
    redrawList(); // the line under the bar names the team
  }
  const field = target.dataset.tmField;
  const was = form.folder;
  if (field === FIELD.folder || field === FIELD.branch) form[field] = /** @type {HTMLInputElement} */ (target).value;
  if (field === FIELD.check) typeCheck(/** @type {HTMLInputElement} */ (target).value);
  if (field === FIELD.caption) form.caption = /** @type {HTMLInputElement} */ (target).value;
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
  offerCheck(redrawList, { typing: true });
  redrawList();
}

/**
 * Draws only what's picked and the team line again, so the field being typed in keeps its caret.
 * @param {HTMLElement} main
 */
export function drawPickList(main) {
  const put = (/** @type {string} */ selector, /** @type {string} */ html) => {
    const el = main.querySelector(selector);
    if (el) el.innerHTML = html;
  };
  put('.tm-goal-chips', chipsHtml());
  put('.tm-team-line-slot', teamLineHtml(teams.list.find(t => t.id === form.team)));
  showCheck(main);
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
 * A click on the start page: a row ticked, the source switched, Add, Edit teams, Cancel or Start. openMenu shows a menu at an
 * element, openPick the To do or issue list in the Add menu's place, leave goes back to the terminals.
 * @param {HTMLElement} target
 * @param {{ redraw: () => void, openRun: (id: string) => void, leave: () => void, ws: Workspace,
 *   openMenu: (items: import('./popups.js').MenuEntry[], anchor: HTMLElement) => HTMLElement | void, openPick: (anchor: HTMLElement) => void }} then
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
  else if (target.closest(`[data-tm-field="${FIELD.allowEverything}"]`)) form.allowEverything = !form.allowEverything;
  else if (act?.dataset.tmStart === ACT.unpick) toggleOut(act.dataset.kind ?? '', act.dataset.id ?? '');
  else if (act?.dataset.tmStart === ACT.add) return openAdd(act, then);
  else if (act?.dataset.tmStart === ACT.save) return openSavePopover(act);
  else if (act?.dataset.tmStart === ACT.start) return void start(then.ws, then.openRun);
  else if (act?.dataset.tmStart === ACT.cancel) return cancel(then);
  else return;
  then.redraw();
}

/** Cancel: the draft is put away, as its row's cross does in the list, and the page gives way to the terminals. @param {Parameters<typeof clickStart>[1]} then */
function cancel(then) {
  discardDraft(then.ws.id);
  then.leave();
}

/** Takes a picked task, issue or file out. @param {string} kind @param {string} id */
function toggleOut(kind, id) {
  if (kind === START_SOURCE.todo) form.picked.delete(id);
  else if (kind === FILE_CHIP_KIND) form.files = form.files.filter(path => path !== id);
  else form.issues.delete(Number(id));
}

/**
 * The Add menu: each entry adds its kind to the goal; the To do and issue lists open in its place.
 * @param {HTMLElement} anchor
 * @param {Parameters<typeof clickStart>[1]} then
 */
function openAdd(anchor, then) {
  loadSavedGoals();
  then.openMenu(addMenuItems(addHandlers(anchor, then)), anchor);
}

/**
 * What each entry of the Add menu does, by ADD_KIND.
 * @param {HTMLElement} anchor
 * @param {Parameters<typeof clickStart>[1]} then
 * @returns {Record<string, () => void>}
 */
function addHandlers(anchor, then) {
  const pick = (/** @type {string} */ source) => () => {
    form.source = source;
    form.search = '';
    if (source === START_SOURCE.issues) showIssues(then.redraw);
    then.openPick(anchor);
  };
  return {
    [ADD_KIND.file]: () => void forDraft(pickMarkdown(), then.redraw),
    [ADD_KIND.todo]: pick(START_SOURCE.todo),
    [ADD_KIND.issues]: pick(START_SOURCE.issues),
    [ADD_KIND.saved]: () => openSaved(anchor, then),
  };
}

/**
 * Does what an Add menu entry does without the menu: the + menu's submenu asks for a Markdown file, or the To do or issue list.
 * @param {string} kind an ADD_KIND
 * @param {HTMLElement} main the page, where the Add button is
 * @param {Parameters<typeof clickStart>[1]} then
 */
export function addFrom(kind, main, then) {
  const anchor = /** @type {HTMLElement | null} */ (main.querySelector(ADD_BUTTON));
  if (anchor) addHandlers(anchor, then)[kind]?.();
}

/** What shows the saved goals once the host has sent them, when Saved goal was picked before it had. @type {(() => void) | null} */
let savedWaiting = null;
on(EVENTS.savedGoals, () => {
  const show = savedWaiting;
  savedWaiting = null;
  show?.();
});

/**
 * The Saved goal entry: its menu, or a waiting one that becomes the menu when the host sends the goals (a cold start).
 * @param {HTMLElement} anchor
 * @param {Parameters<typeof clickStart>[1]} then
 */
function openSaved(anchor, then) {
  if (savedGoals.loaded) return void then.openMenu(savedGoalItems(then), anchor);
  const waiting = then.openMenu([{ label: LOADING, icon: ICONS.star, disabled: true }], anchor);
  // Only while that menu is still the one open: it may have been closed for something else.
  savedWaiting = () => { if (!waiting || isOpen(waiting)) then.openMenu(savedGoalItems(then), anchor); };
}

/** The saved goals as menu entries: one opens the start page filled in. @param {Parameters<typeof clickStart>[1]} then */
function savedGoalItems(then) {
  if (!savedGoals.list.length) return [{ label: NO_SAVED_GOALS, icon: ICONS.star, disabled: true }];
  return savedGoals.list.map(goal => ({ label: goal.name, icon: ICONS.star, action: () => { reopenGoal(goal, then.ws, then.redraw); then.redraw(); } }));
}

/**
 * Opens the start page filled in from a saved goal, without the tasks that are done or gone. Its issues are asked of
 * GitHub one by one and come in when they are known to be open; Start waits for that.
 * Every way of opening a saved goal comes here (the Add menu, the + menu), so each leaves out the same things.
 * @param {import('./savedgoals.js').SavedGoal} goal
 * @param {Workspace} ws
 * @param {() => void} redraw draws the page again, when GitHub has answered
 */
export function reopenGoal(goal, ws, redraw) {
  const openTasks = new Set(todoRows(ws).map(row => row.task.id));
  // Held: the task still exists, is open, and a team has it. A deleted task a run still lists is gone, not held.
  const heldByTeam = (/** @type {string} */ id) => { const found = findTask(id); return !!found && !found.task.done && taken().has(id); };
  const busyTasks = new Set(goal.tasks.filter(id => !openTasks.has(id) && heldByTeam(id)));
  const { fill, left } = leaveOutGone(goal, openTasks, busyTasks);
  openStart(ws.id, { saved: fill }, redraw);
  form.note = goneNote({ ...left, issues: 0 });
  form.checking = goal.issues.length ? addSavedIssues(goal.issues, redraw, left) : Promise.resolve();
}

/**
 * Adds the saved goal's issues that are still open, and says in the note how many were left out. An answer that comes after
 * the form moved on (another workspace, another goal, another folder) is dropped.
 * @param {string[]} refs
 * @param {() => void} redraw
 * @param {{ tasks: number, busy: number }} left what the note already counts
 */
async function addSavedIssues(refs, redraw, left) {
  const draft = form.draft;
  const root = issueRoot();
  const { kept, gone, unchecked } = await checkSavedIssues(refs, root);
  if (draft !== form.draft || root !== issueRoot()) return;
  for (const issue of kept) form.issues.set(issue.number, issue);
  form.note = [goneNote({ ...left, issues: gone }), uncheckedNote(unchecked)].filter(Boolean).join(' ');
  drawNow(redraw);
}

/**
 * Adds the files the host answers with to the goal of the draft that asked, each once, and draws the page again. An answer
 * that comes after the form moved on (another workspace, a saved goal opened) is dropped.
 * @param {Promise<import('./teamstartfiles.js').StartFile[]>} answer
 * @param {() => void} redraw
 */
function forDraft(answer, redraw) {
  const draft = form.draft;
  return answer.then(files => { if (draft === form.draft) addFiles(files, redraw); });
}

/**
 * @param {import('./teamstartfiles.js').StartFile[]} files
 * @param {() => void} redraw
 */
function addFiles(files, redraw) {
  for (const { path, lines } of files) {
    if (!form.files.includes(path)) form.files.push(path);
    form.lines.set(path, lines);
  }
  if (files.length) drawNow(redraw);
}

/**
 * Files dropped on the page, as paths: the Markdown ones join the goal.
 * @param {string[]} paths
 * @param {() => void} redraw
 */
export const dropStart = (paths, redraw) => forDraft(readMarkdown(paths), redraw);

/**
 * Files dropped on the page from a file manager: the Markdown ones join the goal.
 * @param {DataTransfer} dataTransfer
 * @param {() => void} redraw
 */
export const dropFilesStart = (dataTransfer, redraw) => forDraft(readDropped(dataTransfer), redraw);
