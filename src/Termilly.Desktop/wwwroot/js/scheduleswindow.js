// @ts-check
// The Schedules window: every schedule on the left with its next run and last runs, and on the right the selected one's
// form or its runs. It opens from the title bar's clock, the palette, Ctrl+Shift+Y and a run's notification, and is always in a
// window of its own where the system has them, as the Snippets window is.

import { PAGE } from './protocol.js';
import { onTitlePress, SET_HEAD } from './dragout.js';
import { registerWindow, WINDOW } from './windowlist.js';
import { send } from './host.js';
import { state, on, emit, persist, newId, unattendedAgents, EVENTS } from './store.js';
import { restoreFocus, newTab } from './panes.js';
import { closeAll, dropdown, showMenu } from './popups.js';
import { modal, pickFolder, noticeDialog, CONFIRM_DIALOG } from './dialogs.js';
import { escapeHtml, COPIED, ICONS } from './ui.js';
import { fuzzyMatch } from './fuzzy.js';
import { askValues, placeholders, unfilled, filled, NAME_WORDS } from './snippets.js';
import { pickSnippet, endSnippetPick, groupsOf } from './snippetpick.js';
import { byId, find, targetOf, TOOL_COUNT, SCHEDULES_BUTTON_ID } from './dom.js';
import { setCountCircle } from './countcircles.js';
import { detach, closeWindow, focusWindow, isDetached, windowName, growWindow } from './windows.js';
import { fitBox } from './scheduleboxsize.js';
import { readReport, shownText } from './schedulereport.js';
import { withPaths, openReportLink, LINK_CLASS } from './schedulelinks.js';
import {
  schedules, scheduleById, runsOf, saveSchedule, removeSchedule, setScheduleOn, runNow, stopRun, runningNow, clearPastRuns, snippetOf, offeredSnippets,
} from './schedules.js';
import { formHtml, rowHtml, runsHtml, reportHtml, planOf, WHEN_FIELD, WHEN_KIND_SEGMENT, ALL_DAY_FIELD, PICK_SNIPPET } from './scheduleview.js';
import { planClicked } from './planrows.js';
import { newSchedule, minutesOf, nextRun, describeAt, isAllDay, hasEnded, reachesProduction, WHAT, WHERE, WHEN } from './schedulerules.js';

const NAME = 'Schedules';
const WINDOW_KEY = 'schedules';
/** The window's buttons (their data-sch). */
const ACTION = Object.freeze({
  add: 'add', close: 'close', save: 'save', remove: 'delete', run: 'run', stop: 'stop', copy: 'copy', terminal: 'terminal', onOff: 'onOff', file: 'file', browse: 'browse', clear: 'clear',
  values: 'values',
});
/** The two views of a schedule. */
const VIEW = Object.freeze({ form: 'form', runs: 'runs' });
/** How much of the main window it takes the first time. */
const FIRST_SHARE = 0.8;
const KEY_SAVE = 'KeyS';
/** The form's segment for what a schedule runs (scheduleview.js SEGMENTS). */
const WHAT_SEGMENT = 'what';
/** Boxes that show or hide more of the form. */
const REDRAWS = new Set(['allowChanges', 'allowAll', 'toNotepad', 'toFile']);
/** Fields that hold numbers. */
const NUMBERS = new Set(['limitMinutes', 'keepDays', 'every']);
/** The biggest "every", so a day still has a run in it. */
const MAX_EVERY = Object.freeze({ minutes: 1440, hours: 24 });
/** A run's output, under its row. */
const OUTPUT = '.sch-output';

const layer = document.createElement('div');
layer.className = 'modal-layer settings-layer snippets-layer';
layer.hidden = true;
layer.innerHTML = `
  <div class="settings snippets-win schedules-win" role="dialog" aria-modal="true" aria-labelledby="sch-title">
    <div class="set-head">
      <span class="title-icon sch-icon"></span>
      <h2 id="sch-title">${NAME}</h2>
      <span class="cw-sub sch-count"></span>
      <span class="spacer"></span>
      <button class="pane-btn" data-sch="${ACTION.add}" title="New schedule">${ICONS.plus}</button>
      <button class="set-close" data-sch="${ACTION.close}" title="Close (Esc)">${ICONS.closeWindow}</button>
    </div>
    <div class="cw-main">
      <div class="cw-side sw-side">
        <div class="cw-filter"><input class="field" data-sch-search placeholder="Search schedules" spellcheck="false" autocomplete="off"></div>
        <div class="sw-list sch-list" tabindex="0" role="listbox" aria-label="${NAME}"></div>
      </div>
      <div class="sch-main">
        <div class="sch-tabs" hidden>
          <span class="seg"><button type="button" data-view="${VIEW.form}">Schedule</button><button type="button" data-view="${VIEW.runs}">Runs</button></span>
          <span class="spacer"></span>
          <label class="note-pin sch-on"><input type="checkbox" data-sch-on> On</label>
        </div>
        <div class="sw-edit sch-edit"></div>
      </div>
    </div>
  </div>`;
document.body.append(layer);
const box = find(layer, '.schedules-win');
onTitlePress(find(box, SET_HEAD), box);
const head = /** @type {HTMLElement} */ (box.firstElementChild);
const searchEl = /** @type {HTMLInputElement} */ (find(box, '[data-sch-search]'));
const listEl = find(box, '.sch-list');
const tabsEl = find(box, '.sch-tabs');
const onBox = /** @type {HTMLInputElement} */ (find(box, '[data-sch-on]'));
const editEl = find(box, '.sch-edit');
const openButton = byId(SCHEDULES_BUTTON_ID);
const runningCount = find(openButton, TOOL_COUNT);

/** What the form shows: the selected schedule's copy. */
/** @type {Schedule | null} */
let editing = null;
let isNew = false;
/** @type {string} */
let view = VIEW.form;
/** @type {string | null} */
let openRunId = null;
/** Whether "every" runs all day long; unticked, the form asks for From and To. */
let allDay = true;

/** The command or prompt box's kept height, and the window growing for it (scheduleboxsize.js). */
const BOX_SIZE = Object.freeze({
  heights: () => state.schedules.boxHeights,
  /** @param {string} name @param {number} height */
  saveHeight: (name, height) => {
    state.schedules.boxHeights = { ...state.schedules.boxHeights, [name]: height };
    persist();
  },
  /** @param {number} by */
  grow: by => growWindow(WINDOW_KEY, by),
});

const isOpen = () => !layer.hidden || isDetached(WINDOW_KEY);
const saved = () => (editing ? scheduleById(editing.id) : null);
/** @param {Schedule | null} s */
const snapshot = s => JSON.stringify({ ...s, nextAt: 0 });
const isDirty = () => !!editing && (isNew || snapshot(editing) !== snapshot(saved()));
/** The shown schedule as it was saved when the form took it, to tell the user's changes from an agent's. */
let shownAs = '';

/** Shells that can run out of sight or in a terminal, servers, and the rest of what the form picks from. */
function choices() {
  const shells = state.profiles.filter(p => (p.source === 'local' || p.source === 'wsl') && !p.startCommand);
  const servers = state.profiles.filter(p => p.source === 'ssh');
  return { shells, servers, workspaces: state.workspaces.filter(w => !w.tmux), snippets: offeredSnippets().map(s => s.name), fields: fieldsOf(editing) };
}

/**
 * The placeholders of the snippet a schedule runs; none for a command or an agent prompt.
 * @param {Schedule | null} s
 */
function fieldsOf(s) {
  const snippet = s?.what === WHAT.snippet ? snippetOf(s) : undefined;
  return snippet ? placeholders(snippet.command) : [];
}

/**
 * The snippet's placeholders without a value in the schedule: a default doesn't count.
 * @param {Schedule} s
 */
function missingOf(s) {
  const snippet = snippetOf(s);
  return snippet ? unfilled(snippet.command, s.values) : [];
}

/** Asks for the shown snippet's values, the ones it has filled in: the Values button, or a snippet picked that needs some. */
async function askSnippetValues() {
  const s = editing;
  const snippet = s && snippetOf(s);
  const names = snippet ? placeholders(snippet.command) : [];
  if (!s || !snippet || !names.length) return;
  const answer = await askValues(snippet, names, [], [], { given: s.values ?? {}, ok: 'OK', required: true });
  // An agent may have changed what's shown while the user was asked.
  if (!answer || s !== editing || s.what !== WHAT.snippet || s.snippet !== snippet.name) return;
  s.values = filled(answer.values);
  renderForm();
}

/** Opens the snippets list with its search under the form's snippet, to pick another. */
function chooseSnippet() {
  const s = editing;
  if (!s) return;
  pickSnippet(find(editEl, `[data-sch="${PICK_SNIPPET}"]`), {
    groups: () => groupsOf(offeredSnippets()),
    current: s.snippet,
    onPick: name => {
      // An agent may have changed what's shown while the list was open.
      if (s !== editing || name === s.snippet) return;
      s.snippet = name;
      snippetPicked();
      // The form was drawn again: the keyboard stays on the snippet, unless its values are being asked for.
      if (!missingOf(s).length) /** @type {HTMLElement | null} */ (editEl.querySelector(`[data-sch="${PICK_SNIPPET}"]`))?.focus();
    },
  });
}

/** Another snippet picked: the old values were another snippet's, and one that needs values asks for them. */
function snippetPicked() {
  const s = /** @type {Schedule} */ (editing);
  s.values = {};
  renderForm();
  if (missingOf(s).length) askSnippetValues();
}

/**
 * What stops the form being saved; nothing when it can be.
 * @param {Schedule} s
 */
function problemOf(s) {
  const { when } = s;
  if (s.what === WHAT.command && !s.command.trim()) return 'It needs a command.';
  if (s.what === WHAT.snippet && !s.snippet) return 'It needs a snippet.';
  if (s.what === WHAT.agent && !s.prompt.trim()) return 'It needs a prompt.';
  if (s.where === WHERE.server && !s.profile) return 'It needs a server.';
  if (s.where === WHERE.terminal && !s.terminal.trim()) return 'It needs a terminal’s name or a #tag.';
  if (when.kind === WHEN.time && minutesOf(when.at) === null) return 'The time should look like 20:00.';
  if (when.kind === WHEN.every) {
    const most = /** @type {Record<string, number>} */ (MAX_EVERY)[when.unit];
    if (!(when.every >= 1 && when.every <= most)) return `Every should be from 1 to ${most} ${when.unit}.`;
    if (!allDay && !(when.from && when.to)) return 'Fill in From and To, or tick All day.';
    if ([when.from, when.to].some(t => t && minutesOf(t) === null)) return 'From and To should look like 9:00.';
    if (!allDay && minutesOf(when.from) === minutesOf(when.to)) return 'From and To are the same. Tick All day to run all day.';
  }
  if (s.toNotepad && !s.notepadPage.trim()) return 'It needs the Notepad page’s name.';
  if (s.toFile && !s.file.trim()) return 'It needs a file name.';
  if (!(s.limitMinutes >= 1)) return 'Stop it after should be at least a minute.';
  return s.keepDays >= 1 ? '' : 'Keep reports should be at least a day.';
}

/** What the form says about its next run. */
function nextText() {
  const s = /** @type {Schedule} */ (editing);
  if (s.when.kind === WHEN.start) return 'It runs each time Termilly starts.';
  const now = Date.now();
  const at = nextRun(s.when, now);
  return at ? `Next run: ${describeAt(at, now)}. It runs while Termilly is open or in the tray.` : '';
}

/** The list as last drawn. */
let listHtml = '';
/** The runs view as last drawn, with its output. */
let runsShown = '';

function renderList() {
  const q = searchEl.value.trim();
  const all = isNew && editing ? [...schedules(), editing] : schedules();
  const shown = all.filter(s => !q || fuzzyMatch(q, `${s.name} ${s.command} ${s.snippet}`));
  const count = schedules().length;
  find(box, '.sch-count').textContent = `${count} schedule${count === 1 ? '' : 's'}`;
  const now = Date.now();
  const html = shown.length ? shown.map(s => rowHtml(s, runsOf(s.id), { selected: s.id === editing?.id, now })).join('')
    : `<p class="set-desc sw-empty">${q ? 'No schedule matches.' : 'No schedules yet. Run a command or a snippet on time, with New schedule.'}</p>`;
  // The clock ticks every few seconds: the same list drawn again would only flicker.
  if (html !== listHtml) listEl.innerHTML = listHtml = html;
}

function renderForm() {
  const s = /** @type {Schedule} */ (editing);
  // A form drawn again (an agent's edit, another schedule) takes away the button the snippets list picks for.
  endSnippetPick();
  const list = choices();
  // The first on offer is what the form shows, so it's what's saved.
  if (s.where === WHERE.server && !list.servers.some(p => p.id === s.profile)) s.profile = list.servers[0]?.id ?? null;
  if (s.where === WHERE.fresh && !s.wsId) s.wsId = state.activeId;
  if (s.what === WHAT.snippet && !s.snippet) s.snippet = list.snippets[0] ?? '';
  list.fields = fieldsOf(s);
  editEl.innerHTML = formHtml(s, list, problemOf(s), nextText(), { isNew, dirty: isDirty(), allDay });
  for (const select of editEl.querySelectorAll('select')) dropdown(/** @type {HTMLSelectElement} */ (select));
  fitBox(editEl, BOX_SIZE);
}

/** What can change without redrawing the fields being typed in. */
function renderState() {
  const s = /** @type {Schedule} */ (editing);
  const problem = problemOf(s);
  find(editEl, '.sch-problem').textContent = problem;
  find(editEl, '.sch-next').textContent = problem ? '' : nextText();
  /** @type {HTMLButtonElement} */ (find(editEl, `[data-sch="${ACTION.save}"]`)).disabled = !isDirty() || !!problem;
  const run = /** @type {HTMLButtonElement} */ (find(editEl, `[data-sch="${ACTION.run}"]`));
  run.disabled = isNew || isDirty();
}

/**
 * The runs, and the open one's output under it. Drawn whole once its output is read, and not again while nothing changed:
 * the clock's ticks redraw it, and an output emptied and read again flashes.
 */
async function renderRuns() {
  const id = /** @type {Schedule} */ (editing).id;
  const runs = runsOf(id);
  const open = runs.find(r => r.id === openRunId) ?? null;
  const asked = open?.id ?? null;
  let report = '';
  /** @type {string | null} */
  let reportShown = null;
  if (open) {
    const kept = await readReport(open.id);
    reportShown = kept === null ? null : await shownText(kept);
    if (openRunId !== asked || view !== VIEW.runs || editing?.id !== id) return;
    report = reportHtml(open, reportShown);
  }
  // The runs as they are now: they may have been cleared while the report was read.
  const html = runsHtml(runsOf(id), openRunId);
  const whole = html + report;
  if (whole === runsShown) return;
  runsShown = whole;
  editEl.innerHTML = html;
  if (!open) return;
  find(editEl, `[data-run="${asked}"]`).insertAdjacentHTML('afterend', report);
  const output = /** @type {HTMLElement | null} */ (editEl.querySelector(OUTPUT));
  if (output && reportShown !== null) withPaths(output, /** @type {Schedule} */ (editing), reportShown);
}

function render() {
  renderList();
  tabsEl.hidden = !editing;
  if (!editing) {
    runsShown = '';
    editEl.innerHTML = `<p class="set-desc sw-none">${schedules().length ? 'Pick a schedule on the left.' : ''}</p>`;
    return;
  }
  for (const b of tabsEl.querySelectorAll('[data-view]')) b.classList.toggle('on', /** @type {HTMLElement} */ (b).dataset.view === view);
  onBox.checked = editing.on;
  /** @type {HTMLElement} */ (find(tabsEl, '.sch-on')).hidden = isNew;
  if (view === VIEW.form) {
    runsShown = '';
    renderForm();
  } else renderRuns();
}

/**
 * Selects a schedule, on a view.
 * @param {string | null} id
 * @param {{ runId?: string | null }} [options]
 */
function select(id, { runId = null } = {}) {
  const schedule = id ? scheduleById(id) : null;
  editing = schedule ? structuredClone(schedule) : null;
  shownAs = snapshot(editing);
  allDay = !editing || isAllDay(editing.when);
  isNew = false;
  openRunId = runId;
  view = runId ? VIEW.runs : VIEW.form;
  render();
}

/** Asks about changes not saved. False when the user stays. */
async function leave() {
  if (!isDirty()) return true;
  const stay = await modal(CONFIRM_DIALOG, `
    <h3>Leave without saving?</h3>
    <p class="dialog-sub">The changes to this schedule are lost.</p>
    <div class="dialog-actions">
      <button class="btn" data-cancel autofocus>Stay</button>
      <button class="btn danger" data-ok>Leave</button>
    </div>`, (dialog, close) => ({ submit: () => close(true), ok: () => close(true) }));
  return stay === true;
}

/** A form's field changed. @param {HTMLInputElement} field */
function fieldChanged(field) {
  const s = /** @type {Schedule} */ (editing);
  const key = field.name.startsWith(WHEN_FIELD) ? field.name.slice(WHEN_FIELD.length) : field.name;
  const value = field.type === 'checkbox' ? field.checked : NUMBERS.has(key) ? Number(field.value) : field.value;
  const target = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (field.name.startsWith(WHEN_FIELD) ? s.when : s));
  target[key] = value;
}

/**
 * A click on who runs an agent prompt, who reviews it or its rounds, as on To do's Implement card: the schedule takes the plan
 * picked, and the keyboard stays on what was clicked.
 * @param {MouseEvent} e
 * @returns {boolean} whether it was one of those
 */
function planChose(e) {
  const s = editing;
  if (!s) return false;
  const agents = unattendedAgents();
  return planClicked(e, planOf(s), { agents, reviewers: agents }, (plan, control) => {
    s.agent = plan.by;
    s.reviewers = plan.reviewers;
    s.rounds = plan.rounds;
    renderForm();
    renderState();
    /** @type {HTMLElement | null} */ (editEl.querySelector(`[data-plan="${control}"]:not(:disabled)`))?.focus();
  });
}

/**
 * All day ticked takes the hours away; unticked, From and To show, empty.
 * @param {boolean} on
 */
function allDayChanged(on) {
  const { when } = /** @type {Schedule} */ (editing);
  allDay = on;
  when.from = '';
  when.to = '';
  renderForm();
}

/**
 * A segment's choice. Most of them change what the form asks.
 * @param {HTMLElement} button
 */
function segmentChose(button) {
  const s = /** @type {Schedule} */ (editing);
  const { seg, value } = /** @type {{ seg: string, value: string }} */ (button.dataset);
  if (seg === WHEN_KIND_SEGMENT) s.when.kind = value;
  else {
    const place = s.where;
    /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (s))[seg] = value;
    // A server's profile isn't a shell's, and the other way round.
    if (s.where !== place) s.profile = null;
  }
  renderForm();
  if (seg === WHAT_SEGMENT && value === WHAT.snippet && missingOf(s).length) askSnippetValues();
}

/** @param {HTMLElement} button */
function dayChose(button) {
  const s = /** @type {Schedule} */ (editing);
  const day = Number(button.dataset.day);
  const days = s.when.days ?? [];
  s.when.days = days.includes(day) ? days.filter(d => d !== day) : [...days, day].sort((a, b) => a - b);
  button.classList.toggle('on');
  renderState();
}

const confirmProduction = () => modal('confirm prod-confirm', `
  <h3>Run this on production, on time?</h3>
  <p class="dialog-sub">It’ll run with nobody there, each time, without asking again.</p>
  <div class="dialog-actions">
    <button class="btn" data-cancel autofocus>Cancel</button>
    <button class="btn danger" data-ok>Save it</button>
  </div>`, (dialog, close) => ({ submit: () => {}, ok: () => close(true) })).then(answer => answer === true);

async function save() {
  const s = editing;
  if (!s || problemOf(s) || !isDirty()) return;
  // Said in a box, not under the form: Save stays on, so the values left out are named when it's pressed.
  const missing = s.what === WHAT.snippet ? missingOf(s) : [];
  if (missing.length) {
    await noticeDialog({ title: 'Values missing', body: `Fill in ${missing.join(', ')} with the Values button. A schedule doesn't use defaults.` });
    return;
  }
  // Production is where nobody will be there to see what it types.
  if (reachesProduction(s, [...state.tabs.values()], state.profiles) && !(await confirmProduction())) return;
  if (s !== editing) return;
  s.name = s.name.trim() || (s.what === WHAT.snippet ? s.snippet : (s.what === WHAT.agent ? s.prompt : s.command).trim().split(/\s+/).slice(0, NAME_WORDS).join(' '));
  // A snippet's values go with it when the schedule runs something else.
  if (s.what !== WHAT.snippet) delete s.values;
  saveSchedule(s);
  select(s.id);
}

async function removeShown() {
  if (!editing) return;
  if (isNew) {
    isNew = false;
    editing = null;
    render();
    return;
  }
  await deleteSchedule(editing.id, { whileShown: true });
}

/**
 * Deletes a schedule once the user says so: the shown one (Delete) or one in the list (its right-click menu).
 * @param {string} id
 * @param {{ whileShown?: boolean }} [options] whileShown: only if it's still the one shown (Delete is about that one)
 */
async function deleteSchedule(id, { whileShown = false } = {}) {
  const schedule = scheduleById(id);
  if (!schedule || !(await confirmDanger(`Delete ${schedule.name}?`, 'Its reports go with it.', 'Delete'))) return;
  // An agent may have deleted it, or shown another, while the user was asked.
  if (!scheduleById(id) || (whileShown && editing?.id !== id)) return;
  const shown = editing?.id === id;
  removeSchedule(id);
  if (shown) select(schedules()[0]?.id ?? null);
  else render();
}

/**
 * Runs a schedule now. The shown one runs only with no changes left to save, and then shows the run as its Run button does.
 * @param {string} id
 */
function runSchedule(id) {
  const shown = editing?.id === id;
  // Checked again here: the form can change while its menu stays open.
  if (shown && isDirty()) return;
  runNow(id);
  if (!shown) return;
  openRunId = runsOf(id).find(r => !hasEnded(r))?.id ?? null;
  view = VIEW.runs;
  render();
}

/**
 * A saved schedule's right-click menu. Run is off while the form holds its changes not saved, as the Run button is: it
 * would run what was saved, not what's shown.
 * @param {string} id
 */
const rowMenu = id => [
  { label: 'Run', disabled: editing?.id === id && isDirty(), action: () => runSchedule(id) },
  { label: 'Delete', danger: true, action: () => deleteSchedule(id) },
];

// A saved schedule in the list has its own menu; a new one not saved yet has nothing to run or delete.
box.addEventListener('contextmenu', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('.sch-list [data-id]'));
  const id = row?.dataset.id;
  if (!id || !scheduleById(id)) return;
  e.preventDefault();
  showMenu(rowMenu(id), { x: e.clientX, y: e.clientY });
});

/** Clears the shown schedule's past runs and their reports; a run going on stays. */
async function clearShown() {
  const id = editing?.id;
  if (!id || !(await confirmDanger('Clear past runs?', 'Their reports are deleted. A run going on stays.', 'Clear')) || editing?.id !== id) return;
  clearPastRuns(id);
  if (!runsOf(id).some(r => r.id === openRunId)) openRunId = null;
  render();
}

/**
 * Asks before something that can't be undone. True when the user goes ahead.
 * @param {string} title
 * @param {string} text
 * @param {string} button what the button that goes ahead says
 */
async function confirmDanger(title, text, button) {
  const yes = await modal(CONFIRM_DIALOG, `
    <h3>${escapeHtml(title)}</h3>
    <p class="dialog-sub">${escapeHtml(text)}</p>
    <div class="dialog-actions">
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn danger" data-ok>${escapeHtml(button)}</button>
    </div>`, (dialog, close) => ({ submit: () => close(true), ok: () => close(true) }));
  return yes === true;
}

async function add() {
  if (!(await leave())) return;
  editing = newSchedule(newId('s'));
  allDay = true;
  isNew = true;
  view = VIEW.form;
  openRunId = null;
  render();
  /** @type {HTMLElement | null} */ (editEl.querySelector('[name="name"]'))?.focus();
}

/** Opens the shown report as a terminal, output and all, in the workspace in front. */
async function openAsTerminal() {
  const s = /** @type {Schedule} */ (editing);
  const report = openRunId ? await readReport(openRunId) : null;
  if (!report) return;
  const text = await shownText(report);
  const shell = s.where === WHERE.server || s.where === WHERE.hidden ? s.profile ?? undefined : undefined;
  newTab({ profile: shell, wsId: state.activeId, cwd: s.cwd || null, name: s.name, restore: { lines: text.split('\n'), closedAt: Date.now() } });
}

/**
 * Picks the run's folder on this computer: the picker gives it as it's spelled on disk. It's over this window: one owned
 * by the main window would bring that up over a window of its own.
 */
async function browseFolder() {
  const field = /** @type {HTMLInputElement} */ (find(editEl, '[name=cwd]'));
  const path = await pickFolder(field.value || undefined, isDetached(WINDOW_KEY) ? windowName(WINDOW_KEY) : undefined);
  if (!path || !editing) return;
  field.value = path;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** How long Copy says it copied. */
const COPIED_MS = 1500;

/**
 * Copies the open run's output. Through the clipboard of the window it's shown in: the main window's refuses while a
 * window of its own has the focus.
 */
async function copyOutput() {
  const button = /** @type {HTMLButtonElement} */ (find(editEl, `[data-sch="${ACTION.copy}"]`));
  const here = editEl.ownerDocument.defaultView ?? window;
  try {
    await here.navigator.clipboard.writeText(find(editEl, OUTPUT).textContent ?? '');
    button.textContent = COPIED;
  } catch {
    button.textContent = 'Couldn’t copy';
  }
  setTimeout(() => { button.textContent = 'Copy'; }, COPIED_MS);
}

/** @param {string} action */
async function act(action) {
  if (action === ACTION.add) await add();
  else if (action === ACTION.close) closeSchedules();
  else if (action === ACTION.save) await save();
  else if (action === ACTION.remove) await removeShown();
  else if (action === ACTION.run && editing) runSchedule(editing.id);
  else if (action === ACTION.stop && openRunId) stopRun(openRunId);
  else if (action === ACTION.copy) await copyOutput();
  else if (action === ACTION.terminal) await openAsTerminal();
  else if (action === ACTION.browse) await browseFolder();
  else if (action === ACTION.clear) await clearShown();
  else if (action === ACTION.values) await askSnippetValues();
  else if (action === PICK_SNIPPET) chooseSnippet();
  else if (action === ACTION.file) {
    const run = openRunId ? state.schedules.runs.find(r => r.id === openRunId) : null;
    if (run?.file) send(PAGE.openPath, { path: run.file });
  }
}

box.addEventListener('click', e => {
  const target = targetOf(e);
  const row = /** @type {HTMLElement | null} */ (target.closest('[data-id]'));
  const seg = /** @type {HTMLElement | null} */ (target.closest('[data-seg]'));
  const day = /** @type {HTMLElement | null} */ (target.closest('[data-day]'));
  const tab = /** @type {HTMLElement | null} */ (target.closest('[data-view]'));
  const run = /** @type {HTMLElement | null} */ (target.closest('[data-run]'));
  const button = /** @type {HTMLElement | null} */ (target.closest('[data-sch]'));
  const link = /** @type {HTMLElement | null} */ (target.closest(`.${LINK_CLASS}`));
  if (planChose(e)) return;
  if (link && editing) openReportLink(link, editing);
  else if (button) act(/** @type {string} */ (button.dataset.sch));
  else if (seg) segmentChose(seg);
  else if (day) dayChose(day);
  else if (run) {
    openRunId = openRunId === run.dataset.run ? null : run.dataset.run ?? null;
    render();
  } else if (tab) {
    view = /** @type {string} */ (tab.dataset.view);
    render();
  } else if (row) leave().then(go => go && select(row.dataset.id ?? null));
});

for (const event of ['input', 'change']) {
  editEl.addEventListener(event, e => {
    const field = /** @type {HTMLInputElement} */ (targetOf(e));
    if (!editing || !field.name || !editEl.contains(field)) return;
    if (field.name === ALL_DAY_FIELD) {
      allDayChanged(field.checked);
      return;
    }
    fieldChanged(field);
    if (REDRAWS.has(field.name)) renderForm();
    else renderState();
  });
}

onBox.addEventListener('change', () => {
  if (!editing || isNew) return;
  setScheduleOn(editing.id, onBox.checked);
  editing.on = onBox.checked;
  // It's saved at once, so it's no change of the user's still to save.
  shownAs = snapshot({ ...JSON.parse(shownAs), on: onBox.checked });
  editing.nextAt = saved()?.nextAt ?? null;
});

searchEl.addEventListener('input', renderList);

box.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    e.preventDefault();
    closeSchedules();
  } else if (e.ctrlKey && !e.shiftKey && e.code === KEY_SAVE) {
    e.preventDefault();
    save();
  }
  e.stopPropagation();
});

/** @param {boolean} open */
function keepOpen(open) {
  emit(EVENTS.sidebar); // its Windows group lists it while it's open
  if (state.schedules.open === open) return;
  state.schedules.open = open;
  persist();
}

function closed() {
  // The snippets list it opened goes with it, even when its window was closed from outside (Alt+F4).
  endSnippetPick();
  keepOpen(false);
  layer.hidden = true;
  layer.style.visibility = '';
  editing = null;
  isNew = false;
  restoreFocus();
}

/** Moves it into a window of its own; false where there are none (macOS for now). */
function detachSchedules() {
  const w = Math.round(innerWidth * FIRST_SHARE), h = Math.round(innerHeight * FIRST_SHARE);
  return detach(WINDOW_KEY, {
    el: box, title: NAME, askClose: closeSchedules, close: closeSchedules, header: head, remember: true, returnable: false,
    firstPlace: { x: Math.round(screenX + (innerWidth - w) / 2), y: Math.round(screenY + (innerHeight - h) / 2), w, h },
    onClosed: () => {
      layer.append(box);
      closed();
    },
    onMoved: () => {
      layer.hidden = true;
      layer.style.visibility = '';
      searchEl.focus();
      // Laid out in its own window now: a box drawn while hidden takes its kept height.
      if (editing && view === VIEW.form) fitBox(editEl, BOX_SIZE);
    },
  });
}

/** Opens the window; on a schedule or a run, or the first. @param {{ scheduleId?: string, runId?: string }} [options] */
export function openSchedules({ scheduleId, runId } = {}) {
  closeAll();
  const scheduleOfRun = runId ? state.schedules.runs.find(r => r.id === runId)?.scheduleId : scheduleId;
  if (!isOpen()) {
    layer.hidden = false;
    layer.style.visibility = 'hidden';
    keepOpen(true);
    if (!detachSchedules()) {
      layer.style.visibility = '';
      searchEl.focus();
    }
  } else if (isDetached(WINDOW_KEY)) focusWindow(WINDOW_KEY);
  if (scheduleOfRun) select(scheduleOfRun, { runId });
  else if (!editing) select(schedules()[0]?.id ?? null);
}

export async function closeSchedules() {
  if (!isOpen() || !(await leave())) return;
  if (isDetached(WINDOW_KEY)) {
    closeWindow(WINDOW_KEY, { quiet: true });
    layer.append(box);
  }
  closed();
}

export const toggleSchedules = () => (isDetached(WINDOW_KEY) ? focusWindow(WINDOW_KEY) : isOpen() ? closeSchedules() : openSchedules());

registerWindow(WINDOW.schedules, {
  label: NAME, icon: /** @type {Element} */ (byId(SCHEDULES_BUTTON_ID).firstElementChild).outerHTML, isOpen, open: () => openSchedules(), close: closeSchedules,
});

/** At start: open again if it was open when Termilly closed. */
export function initSchedulesWindow() {
  if (state.schedules.open) openSchedules();
}

on(EVENTS.openSchedules, options => openSchedules(options));

// A run's news, or the clock's: what's being edited stays as it is, and the rest shows it.
/**
 * The shown schedule changed or went elsewhere (an agent's edit_schedule, set_schedule or delete_schedule): the form
 * follows, unless the user changed it, so Save never brings back an old copy. True when it was shown again.
 */
function followOutsideChange() {
  if (!editing || isNew) return false;
  const now = saved();
  if (!now) {
    select(schedules()[0]?.id ?? null);
    return true;
  }
  if (snapshot(editing) !== shownAs || snapshot(now) === shownAs) return false;
  editing = structuredClone(now);
  shownAs = snapshot(editing);
  allDay = isAllDay(editing.when);
  render();
  return true;
}

const newsCame = () => {
  const count = runningNow().length;
  setCountCircle(runningCount, count);
  runningCount.hidden = !count;
  if (!isOpen()) return;
  renderList();
  if (followOutsideChange()) return;
  if (editing && view === VIEW.runs) render();
};
on(EVENTS.schedules, newsCame);
on(EVENTS.scheduleClock, newsCame);

openButton.addEventListener('click', toggleSchedules);
find(box, '.sch-icon').innerHTML = /** @type {Element} */ (openButton.firstElementChild).outerHTML;
emit(EVENTS.schedules);
