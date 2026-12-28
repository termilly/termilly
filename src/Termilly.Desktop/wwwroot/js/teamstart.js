// @ts-check
// Starting a run in a workspace (the team page with no run on it, js/teampage.js): what the team should build, written
// or picked from that workspace's To do lists and its folder's GitHub issues (several make one run), which team, the
// folder, the branch and the check that must pass before a task is accepted. A goal only written becomes a To do task too,
// so every run has one home, its plan shown there as steps.

import { emit, on, EVENTS } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { isOpen } from './popups.js';
import { findTask } from './todo.js';
import { teams } from './teamstate.js';
import { iconHtml } from './teamviews.js';
import { loadPickIssues, forgetPickIssues, pickIssues } from './teampick.js';
import { SECTION } from './settings/page.js';
import { savedGoals, loadSavedGoals } from './savedgoals.js';
import { ADD_KIND, FILE_CHIP_KIND } from './teamstartadd.js';
import { FIELD, ACT, ADD_CHIPS, GOAL_BOX, startPageHtml, startTopHtml, pickedHtml, membersHtml } from './teamstartview.js';
import { pickMarkdown, readMarkdown, readDropped } from './teamstartfiles.js';
import { form, issueRoot, beginStart, openStart as openForm, startFormOf, START_SOURCE, draftName, discardDraft } from './teamstartform.js';
import { todoListHtml, issueListHtml, todoRows, taken } from './teamstartlist.js';
import { start } from './teamstartrun.js';
import { offerCheck, typeCheck } from './teamstartcheck.js';
import { openSavePopover } from './teamstartsavepop.js';
import { leaveOutGone, goneNote, uncheckedNote, checkSavedIssues } from './teamstartsave.js';

export { beginStart, startFormOf, START_SOURCE, startTopHtml };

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

/** What redraws the open pick list; set while it's open (js/teamstartpick.js). @type {(() => void) | null} */
let listOpen = null;
/** @param {(() => void) | null} redraw */
export const onPickListChanged = redraw => { listOpen = redraw; };
/** The list that drew with `redraw` closed: a newer list opened meanwhile keeps its own. @param {() => void} redraw */
export const pickListClosed = redraw => { if (listOpen === redraw) listOpen = null; };

/**
 * Draws what an answer from the host changed: in place while the pick list is open, else the page.
 * @param {() => void} redraw
 */
const drawNow = redraw => (listOpen ? listOpen() : redraw());

/** Said in the Saved goal menu until the host has sent the goals. */
const LOADING = 'Loading';
/** Said in it when nothing is saved yet. */
const NO_SAVED_GOALS = 'No saved goals';

/**
 * Draws the page's bar for a new run.
 * @param {HTMLElement} top
 */
export function drawStartTop(top) {
  top.innerHTML = startTopHtml();
}

/**
 * What To do task and GitHub issue open: the search and the list of the kind added.
 * @param {Workspace} ws
 */
export const pickListHtml = ws => (form.source === START_SOURCE.todo ? todoListHtml(ws) : issueListHtml());

/** The pick list: the search, then the list. @param {Workspace} ws */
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
  keepingPlace(main, () => {
    // The Add chips are kept through a redraw (the teams changing, say): a menu or a pick list hangs from one, outside the page.
    const adds = main.querySelector(ADD_CHIPS);
    main.innerHTML = startPageHtml(ws);
    if (adds) main.querySelector(ADD_CHIPS)?.replaceWith(adds);
  });
  offerCheck(() => showCheck(main));
}

/** The page itself, which scrolls. */
const PAGE = '.tm-start';

/**
 * How to find what has the keyboard again once the page is drawn anew; empty for anything else.
 * @param {HTMLElement} el
 */
function placeOf(el) {
  const { tmField, tmStart, kind, id } = el.dataset;
  if (tmField) return `[data-tm-field="${tmField}"]`;
  if (tmStart) return `[data-tm-start="${tmStart}"]${kind ? `[data-kind="${kind}"]` : ''}${id ? `[data-id="${CSS.escape(id)}"]` : ''}`;
  return el.classList.contains(GOAL_BOX) ? `.${GOAL_BOX}` : '';
}

/**
 * Draws the page where it was scrolled to, with the goal's box as tall as you made it, without taking the keyboard from
 * what has it nor the caret from where you type (an answer from GitHub can come in meanwhile).
 * @param {HTMLElement} main
 * @param {() => void} draw
 */
function keepingPlace(main, draw) {
  const at = /** @type {HTMLInputElement | null} */ (main.ownerDocument?.activeElement);
  const place = at && main.contains(at) ? placeOf(at) : '';
  const [start, end] = [at?.selectionStart ?? null, at?.selectionEnd ?? null];
  const scrolled = main.querySelector(PAGE)?.scrollTop ?? 0;
  const goal = () => /** @type {HTMLElement | null} */ (main.querySelector(`.${GOAL_BOX}`));
  const before = goal();
  const height = before?.style?.height ?? '';
  const goalScroll = before?.scrollTop ?? 0;
  draw();
  const box = goal();
  if (box?.style && height) box.style.height = height;
  const again = place ? /** @type {HTMLInputElement | null} */ (main.querySelector(place)) : null;
  again?.focus({ preventScroll: true });
  if (again && start !== null) again.setSelectionRange(start, end);
  if (box) box.scrollTop = goalScroll;
  const page = main.querySelector(PAGE);
  if (page) page.scrollTop = scrolled;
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
  if (target.classList.contains(GOAL_BOX)) form.goal = /** @type {HTMLTextAreaElement} */ (target).value;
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
  put('.tm-goal-chips', pickedHtml());
  put('.tm-team-line-slot', membersHtml());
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
 * A click on the start page: a row ticked, something added, a team, Manage teams, Cancel or Start. openMenu shows a menu at an
 * element, openPick the To do or issue list there, leave goes back to the terminals.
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
  else if (act?.dataset.tmStart === ACT.team) form.team = act.dataset.id ?? '';
  else return clickAct(act, then);
  then.redraw();
}

/** A click that changes nothing on the page itself. @param {HTMLElement | null} act @param {Parameters<typeof clickStart>[1]} then */
function clickAct(act, then) {
  switch (act?.dataset.tmStart) {
    case ACT.add: return addHandlers(act, then)[act.dataset.kind ?? '']?.();
    case ACT.manageTeams: return void emit(EVENTS.openSettings, SECTION.teams);
    case ACT.save: return openSavePopover(act);
    case ACT.start: return void start(then.ws, then.openRun);
    case ACT.cancel: return cancel(then);
    default:
  }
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
 * What each Add chip does, by ADD_KIND.
 * @param {HTMLElement} anchor the chip, which its menu or list hangs from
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
    [ADD_KIND.saved]: () => {
      loadSavedGoals();
      openSaved(anchor, then);
    },
  };
}

/**
 * Does what an Add chip does, for the + menu's submenu: asks for a Markdown file, or opens the To do or issue list.
 * @param {string} kind an ADD_KIND
 * @param {HTMLElement} main the page, where the chip is
 * @param {Parameters<typeof clickStart>[1]} then
 */
export function addFrom(kind, main, then) {
  const anchor = /** @type {HTMLElement | null} */ (main.querySelector(`[data-tm-start="${ACT.add}"][data-kind="${kind}"]`));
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
 * The Saved goal chip: its menu, or a waiting one that becomes the menu when the host sends the goals (a cold start).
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
 * Every way of opening a saved goal comes here (its chip, the + menu), so each leaves out the same things.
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
