// @ts-check
// The snippets window: the snippets of the repository the focused terminal is in, this computer's, and the
// repository's VS Code tasks, in one place to manage them, in the Git window's look. Commands and Prompts as tabs, the
// list on the left (searchable, narrowed to one place by the bar over it), the selected snippet's editor on the right,
// saved with Save (leaving a snippet with changes not saved asks about them). A task, and a snippet the repository's
// .termilly.yml lists, are shown as they are: they're changed in their file. It opens from the snippets list's New and
// Manage (js/snippetpick.js) and the palette. Its markup is in js/snippetswindowparts.js.

import { state, on, persist, runningAgent, EVENTS } from './store.js';
import { SNIPPET_KIND, kindOf, kindFor, fillsKnown, kindFields } from './snippetkinds.js';
import { usedLine, fillableIn, insertName, insertAsked, knownFor } from './snippetfields.js';
import {
  ACTION, PLACE, SWITCH, placeOf, isFromFile, placesHtml, rowHtml, formHtml, fileEntryHtml, whereLine, isSwitch, switchOn, setSwitch,
} from './snippetswindowparts.js';
import { onTitlePress, SET_HEAD } from './dragout.js';
import { focusedTab, restoreFocus } from './panes.js';
import { closeAll, dropdown, showMenu, SEPARATOR } from './popups.js';
import { escapeHtml, ICONS } from './ui.js';
import { modal, CONFIRM_DIALOG } from './dialogs.js';
import { fuzzyMatch } from './fuzzy.js';
import { PAGE } from './protocol.js';
import { send } from './host.js';
import {
  placeholders, saveSnippet, newSnippetId, globalSnippets, repoHere, whereOf, readEditor,
  SNIPPET_SCOPE, SNIPPET_FIELD, IN_REPO, RUN_LABEL, PROMPT_LABEL, SEND_LABEL, VALUES_HINT,
} from './snippets.js';
import { LAYOUT_FILE, TASKS_FILE, repoByRoot } from './reposnippets.js';
import { runAny } from './taskrun.js';
import { toggleSnippetPick, SNIPPETS_BUTTON } from './snippetpick.js';
import { byId, find, targetOf } from './dom.js';
import { detach, closeWindow, focusWindow, isDetached } from './windows.js';

/** @typedef {import('./reposnippets.js').ListedSnippet} ListedSnippet */

/**
 * A new snippet not saved yet, with where it's to be kept ('global', or IN_REPO and a repository's folder).
 * @typedef {{ id: string, name: string, command: string, description?: string | null, enter: boolean,
 *   where: string, kind: string | null, fill: boolean | null }} Draft
 */

/**
 * A row of the list: a snippet, where it's kept ('global', IN_REPO and its repository, or SNIPPET_SCOPE's shared or
 * task for the ones changed in their file), and whether it's the new one not saved yet.
 * @typedef {{ s: ListedSnippet | Draft, where: string, isDraft?: boolean }} Entry
 */


/** The tabs: commands and prompts, by their kind (data-kind). */
const KIND_TABS = Object.freeze([[SNIPPET_KIND.command, 'Commands'], [SNIPPET_KIND.prompt, 'Prompts']]);

/** Its window when it's in one of its own (js/windows.js). */
const WINDOW_KEY = 'snippets';
const NAME = 'Snippets';
/** What the "Save the changes?" question can answer, besides Cancel. */
const ANSWER = Object.freeze({ save: 'save', discard: 'discard' });
/** The window's shortcuts with Ctrl (KeyboardEvent.code): save, and a new snippet. */
const KEY = Object.freeze({ save: 'KeyS', newSnippet: 'KeyN' });
/** What the line under the name says while there are changes not saved. */
const CHANGED = 'Changed, not saved';

const layer = document.createElement('div');
layer.className = 'modal-layer settings-layer snippets-layer';
layer.hidden = true;
layer.innerHTML = `
  <div class="settings snippets-win sn-win" role="dialog" aria-modal="true" aria-labelledby="sw-title">
    <div class="set-head">
      <span class="title-icon sw-icon"></span>
      <h2 id="sw-title">Snippets</h2>
      <span class="cw-sub sn-repo"></span>
      <span class="spacer"></span>
      <button class="pane-btn" data-sw="${ACTION.new}" title="New command">${ICONS.plus}</button>
      <button class="set-close" data-sw="${ACTION.close}" title="Close (Esc)">${ICONS.closeWindow}</button>
    </div>
    <div class="gw-tabbar"><span class="seg gw-tabs sn-tabs" role="tablist" aria-label="Kind"></span></div>
    <div class="cw-main">
      <div class="cw-side sn-side">
        <div class="cw-filter"><input class="field" data-sw-search placeholder="Search snippets and tasks" spellcheck="false" autocomplete="off"></div>
        <div class="gw-issue-bar sn-bar"></div>
        <div class="gw-list sn-list" tabindex="0" role="listbox" aria-label="Snippets"></div>
      </div>
      <div class="sn-edit"></div>
    </div>
  </div>`;
document.body.append(layer);
/** The window itself: over the page, or moved into a window of its own. */
const box = find(layer, '.snippets-win');

/**
 * The window's element a selector finds (the markup above always has it).
 * @param {string} sel
 */
const $ = sel => /** @type {HTMLElement} */ (box.querySelector(sel));
const searchEl = /** @type {HTMLInputElement} */ ($('[data-sw-search]'));
const listEl = $('.sn-list');
const editEl = $('.sn-edit');
/** Its header: its title bar in a window of its own, and what drags it out into one. */
const head = $(SET_HEAD);
onTitlePress(head, box);
/** The title bar's button that opens the snippets list. */
const openButton = byId(SNIPPETS_BUTTON);

/** @type {string | null} */
let selectedId = null;
/** @type {Draft | null} */
let draft = null; // a new snippet not saved yet: { id, name, command, description, enter, where }
/** @type {Entry[]} */
let shown = []; // the rows in the list's order
/** Where the list looks (PLACE); back to everywhere when that place holds nothing. */
let place = /** @type {string} */ (PLACE.all);
/** The tab shown: commands or prompts. */
let kind = /** @type {string} */ (SNIPPET_KIND.command);

const isOpen = () => !layer.hidden || isDetached(WINDOW_KEY);

/**
 * Every snippet of both kinds with where it's kept: the focused terminal's repository's, this computer's, then its tasks.
 * @returns {Entry[]}
 */
function bothKinds() {
  const repo = repoHere();
  return [
    ...(repo?.snippets ?? []).map(s => ({ s, where: whereOf(s) })),
    ...(repo?.shared ?? []).map(s => ({ s, where: SNIPPET_SCOPE.shared })),
    ...globalSnippets().map(s => ({ s, where: SNIPPET_SCOPE.global })),
    ...(repo?.tasks ?? []).map(s => ({ s, where: SNIPPET_SCOPE.task })),
  ];
}

/** The snippets of the tab shown: its commands (tasks with them), or its prompts. */
const everySnippet = () => bothKinds().filter(e => kindOf(e.s) === kind);

/** The tabs, with how many of each kind there are, and the repository the window shows. */
function renderTabs() {
  const all = bothKinds();
  $('.sn-tabs').innerHTML = KIND_TABS.map(([k, label]) => `<button class="${k === kind ? 'on' : ''}" role="tab" aria-selected="${k === kind}" data-kind="${k}">${label}<b class="sn-count">${all.filter(e => kindOf(e.s) === k).length}</b></button>`).join('');
  find(box, `[data-sw="${ACTION.new}"]`).title = kind === SNIPPET_KIND.prompt ? 'New prompt' : 'New command';
  searchEl.placeholder = kind === SNIPPET_KIND.prompt ? 'Search prompts' : 'Search snippets and tasks';
  $('.sn-repo').textContent = repoHere()?.name ?? '';
}

/**
 * Shows the other tab, once the snippet on screen is saved or let go; its first snippet.
 * @param {string} next
 */
async function showKind(next) {
  if (next === kind || !(await leave())) return;
  kind = next;
  draft = null;
  selectedId = null;
  renderList();
  select(shown[0]?.s.id ?? null);
  if (!shown.length) renderEditor();
}

/**
 * Looks in another place, keeping the snippet on screen.
 * @param {string} next
 */
function showPlace(next) {
  place = next;
  renderList();
}

/** @returns {Entry | null} */
function current() {
  if (draft && draft.id === selectedId) return { s: draft, where: draft.where, isDraft: true };
  return everySnippet().find(e => e.s.id === selectedId) ?? null;
}

// ---- The list ----

function renderList() {
  const q = searchEl.value.trim();
  const all = everySnippet();
  if (!all.some(e => placeOf(e.where) === place)) place = PLACE.all;
  if (draft) all.unshift({ s: draft, where: draft.where, isDraft: true });
  shown = all.filter(e => e.isDraft || ((place === PLACE.all || placeOf(e.where) === place)
    && (!q || fuzzyMatch(q, `${e.s.name} ${e.s.command} ${e.s.description ?? ''}`))));
  renderTabs();
  const repo = repoHere();
  $('.sn-bar').innerHTML = placesHtml(all.filter(e => !e.isDraft).map(e => e.where), place, shown.length, repo);
  listEl.innerHTML = shown.length ? shown.map(e => rowHtml(e, e.s.id === selectedId, repo)).join('')
    : `<p class="set-desc sn-empty">${q || place !== PLACE.all ? 'Nothing matches.' : emptyText()}</p>`;
  listEl.querySelector('.sn-row.selected')?.scrollIntoView({ block: 'nearest' });
}

/** What the list says with nothing in the tab shown. */
const emptyText = () => (kind === SNIPPET_KIND.prompt
  ? 'No prompts yet. Make one with New prompt: it goes in an agent’s input, from the snippets list or snippet: in the Chat view.'
  : 'No snippets yet. Make one with New command, or use “Save the last command as a snippet” in a terminal’s menu.');

/** @param {string | null} id */
function select(id) {
  if (id === selectedId) return;
  // A new snippet that's left (saved or not) is done with.
  if (draft && draft.id === selectedId) draft = null;
  selectedId = id;
  renderList();
  renderEditor();
}

// ---- The editor ----

function renderEditor() {
  const e = current();
  if (!e) {
    editEl.innerHTML = `<p class="set-desc sn-none">${shown.length ? 'Pick a snippet on the left.' : ''}</p>`;
    return;
  }
  if (isFromFile(e.where)) {
    editEl.innerHTML = fileEntryHtml(/** @type {ListedSnippet} */ (e.s), e.where === SNIPPET_SCOPE.task, fileOf(e));
    labelRun(false, true);
    return;
  }
  editEl.innerHTML = formHtml(e, repoHere());
  dropdown(/** @type {HTMLSelectElement} */ (editEl.querySelector(`select[name="${SNIPPET_FIELD.where}"]`)));
  setSwitch(find(editEl, `[name="${SNIPPET_FIELD.fill}"]`), fillsKnown(e.s));
  renderState();
}

/**
 * The editor's field by its name. A switch answers as a checkbox does (checked), so readEditor reads it the same way.
 * @param {string} name
 */
function field(name) {
  const el = /** @type {HTMLInputElement | null} */ (editEl.querySelector(`[name="${name}"]`));
  if (!el || !isSwitch(el)) return /** @type {HTMLInputElement} */ (el);
  return /** @type {HTMLInputElement} */ (/** @type {unknown} */ ({ checked: switchOn(el), value: '' }));
}

function read() {
  return {
    name: field(SNIPPET_FIELD.name).value.trim(),
    command: field(SNIPPET_FIELD.command).value.trim(),
    description: field(SNIPPET_FIELD.description).value.trim() || undefined,
    enter: field(SNIPPET_FIELD.enter).checked,
    where: field(SNIPPET_FIELD.where).value,
    onlyMe: editEl.querySelector(`[name="${SNIPPET_FIELD.onlyMe}"]`) ? field(SNIPPET_FIELD.onlyMe).checked : false,
    prompt: field(SNIPPET_FIELD.kind).value === SNIPPET_KIND.prompt,
    fill: field(SNIPPET_FIELD.fill).checked,
  };
}

/** Whether the editor holds anything not saved: a new snippet with something in it, or a changed one. */
function isDirty() {
  const e = current();
  if (!e || !editEl.querySelector(`[name="${SNIPPET_FIELD.name}"]`)) return false;
  const now = read();
  if (e.isDraft) return !!(now.name || now.command || now.description);
  return now.name !== e.s.name || now.command !== e.s.command || (now.description ?? '') !== (e.s.description ?? '')
    || now.enter !== (e.s.enter !== false) || now.where !== e.where || now.onlyMe !== (repoHere()?.onlyMe ?? false)
    || (fillableIn(placeholders(now.command), now.prompt).length > 0 && now.fill !== fillsKnown(e.s));
}

/**
 * The editor's button by what it does.
 * @param {string} action
 */
const actionButton = action => /** @type {HTMLButtonElement} */ (find(editEl, `[data-sw="${action}"]`));

/**
 * Run's label: Run or Type it for a command (with its icon), Send or Put in the agent's input for a prompt.
 * @param {boolean} prompt
 * @param {boolean} enter
 */
function labelRun(prompt, enter) {
  const label = prompt ? (enter ? SEND_LABEL : PROMPT_LABEL) : enter ? RUN_LABEL : 'Type it';
  actionButton(ACTION.run).innerHTML = `${prompt ? '' : ICONS.play}${escapeHtml(label)}`;
}

/** The values the text uses, "Only for me" only for a repository, and which buttons show and what they can do now. */
function renderState() {
  const e = current();
  if (!e || !editEl.querySelector(`[name="${SNIPPET_FIELD.name}"]`)) return;
  const { command, enter, where, prompt, fill } = read();
  editEl.querySelector('[data-only-me]')?.toggleAttribute('hidden', !where.startsWith(IN_REPO));
  const vars = placeholders(command);
  const fillable = fillableIn(vars, prompt);
  find(editEl, '[data-fill-row]').hidden = !fillable.length;
  find(editEl, '[data-fill-names]').textContent = fillable.join(', ');
  find(editEl, '[data-uses]').innerHTML = usedLine(vars, { fills: fill, prompt }) || VALUES_HINT;
  const dirty = isDirty();
  // Changes not saved: Cancel and Save in place of Duplicate and Delete. A new snippet has Discard and Save throughout.
  actionButton(ACTION.cancel).hidden = !dirty || !!e.isDraft;
  actionButton(ACTION.save).hidden = !dirty && !e.isDraft;
  actionButton(ACTION.save).disabled = !dirty || !command;
  actionButton(ACTION.duplicate).hidden = dirty || !!e.isDraft;
  actionButton(ACTION.delete).hidden = dirty && !e.isDraft;
  const sub = find(editEl, '[data-sub]');
  if (!e.isDraft) sub.innerHTML = dirty ? `<span class="sn-dirty">${CHANGED}</span>` : whereLine(e.where, repoHere());
  const run = actionButton(ACTION.run);
  const tab = focusedTab();
  const agent = !!tab && !!runningAgent(tab);
  run.disabled = dirty || !command || !tab || (prompt && !agent);
  run.title = dirty ? 'Save the changes first' : prompt && !agent ? 'The focused terminal runs no agent' : prompt ? 'Into the focused agent’s input' : 'Run it in the focused terminal';
  labelRun(prompt, enter);
}

/** Puts back what the snippet on screen holds saved, dropping the changes. */
const cancel = () => renderEditor();

/**
 * Add value's menu: the values Termilly fills in, then one to ask for; each goes in at the caret.
 * @param {HTMLElement} anchor
 */
function addValue(anchor) {
  const text = /** @type {HTMLTextAreaElement} */ (find(editEl, `[name="${SNIPPET_FIELD.command}"]`));
  showMenu([
    ...knownFor(read().prompt).map(k => ({ label: `{{${k.name}}}`, hint: escapeHtml(k.about), action: () => insertName(text, k.name) })),
    SEPARATOR,
    { label: 'A value to ask for', action: () => insertAsked(text) },
  ], anchor, { className: 'sn-values-menu' });
}

/**
 * Flips a switch in the editor.
 * @param {HTMLElement} sw
 */
function flip(sw) {
  setSwitch(sw, !switchOn(sw));
  renderState();
}
/** Saves what the editor holds; false when it can't (no command). The name falls back to the command's first words. */
async function save() {
  const e = current();
  if (!e) return false;
  const next = readEditor(field, e.s.id);
  if (!next) {
    find(editEl, '[name="command"]').focus();
    return false;
  }
  const { where, onlyMe } = read();
  const saved = await write(next.id, next, where, onlyMe);
  // Not written (a file that can't be): the editor keeps what was typed.
  if (!saved.ok) return false;
  if (e.isDraft) draft = null;
  selectedId = saved.id ?? next.id;
  renderList();
  renderEditor();
  return true;
}

let saving = false;

/**
 * Saves through snippets.js without the window redrawing itself from the change it made; resolves what it did.
 * @param {string} id
 * @param {SnippetSetting | null} next
 * @param {string} where
 * @param {boolean} [onlyMe]
 */
async function write(id, next, where, onlyMe) {
  saving = true;
  try { return await saveSnippet(id, next, where, { onlyMe }); } finally { saving = false; }
}

editEl.addEventListener('input', renderState);
editEl.addEventListener('change', renderState);

/**
 * Before leaving the snippet on screen: with changes not saved, asks whether to save them. False when the user
 * stays (Cancel, or Save without a command).
 */
async function leave() {
  if (!isDirty()) return true;
  const name = read().name || current()?.s.name || 'this snippet';
  const answer = await modal(CONFIRM_DIALOG, `
    <h3>Save the changes to ${escapeHtml(name)}?</h3>
    <p class="dialog-sub">They’re lost if you don’t save them.</p>
    <div class="dialog-actions">
      <button class="btn" data-cancel>Cancel</button>
      <span class="spacer"></span>
      <button class="btn" data-discard>Don’t save</button>
      <button class="btn primary" data-ok autofocus>Save</button>
    </div>`, (dialog, close) => {
    find(dialog, '[data-discard]').addEventListener('click', () => close(ANSWER.discard));
    return { submit: () => close(ANSWER.save) };
  });
  if (answer === ANSWER.save) return save();
  if (answer === ANSWER.discard) {
    if (draft && draft.id === selectedId) draft = null;
    renderEditor();
    return true;
  }
  /** @type {HTMLElement | null} */ (editEl.querySelector('[name="name"]'))?.focus();
  return false;
}

/**
 * Goes to another snippet, once the one on screen is saved or let go.
 * @param {string | null} id
 * @param {{ focusList?: boolean }} [options]
 */
async function go(id, { focusList = false } = {}) {
  if (id === selectedId || !(await leave())) return;
  select(id);
  if (focusList) listEl.focus();
}

/**
 * A new snippet, kept in the focused terminal's repository when it's in one.
 * @param {Partial<Draft>} [from] what it starts with (a copy of a task)
 */
async function newSnippet(from = {}) {
  if (!(await leave())) return;
  const repo = repoHere();
  const prompt = kind === SNIPPET_KIND.prompt;
  draft = {
    id: newSnippetId(), name: '', command: '', description: undefined, enter: !prompt, where: repo ? `${IN_REPO}${repo.root}` : SNIPPET_SCOPE.global,
    kind: prompt ? SNIPPET_KIND.prompt : null, fill: true, ...from,
  };
  searchEl.value = '';
  selectedId = null;
  select(draft.id);
  /** @type {HTMLElement | null} */ (editEl.querySelector('[name="name"]'))?.focus();
}

async function remove() {
  const e = current();
  if (!e || isFromFile(e.where)) return;
  const at = shown.findIndex(x => x.s.id === e.s.id);
  if (e.isDraft) draft = null;
  else await write(e.s.id, null, e.where);
  const rest = shown.filter(x => x.s.id !== e.s.id);
  selectedId = null;
  select(rest[Math.min(at, rest.length - 1)]?.s.id ?? null);
}

async function duplicate() {
  if (!(await leave())) return;
  const e = current();
  if (!e || e.isDraft || isFromFile(e.where)) return;
  const copy = { ...e.s, id: newSnippetId(), name: `${e.s.name} copy` };
  const saved = await write(copy.id, /** @type {SnippetSetting} */ (copy), e.where);
  if (!saved.ok) return;
  selectedId = null;
  select(saved.id ?? copy.id);
  /** @type {HTMLInputElement | null} */ (editEl.querySelector('[name="name"]'))?.select();
}

/** Runs the snippet shown (a task in a new terminal); the window stays open for the next one. */
function run() {
  const e = current();
  if (!e || e.isDraft || isDirty() || !e.s.command) return;
  runAny(/** @type {ListedSnippet} */ (e.s));
}

/** A task's or .termilly.yml snippet's file, opened in the app that opens it. */
function openFile() {
  const e = current();
  const root = /** @type {ListedSnippet | undefined} */ (e?.s)?.root;
  if (!e || !root) return;
  const file = fileOf(e);
  send(PAGE.openPath, { path: `${file === TASKS_FILE ? repoByRoot(root)?.tasksRoot ?? root : root}/${file}` });
}

/**
 * The file a task or .termilly.yml snippet is in, relative to the repository.
 * @param {Entry} e
 */
const fileOf = e => (e.where === SNIPPET_SCOPE.task ? /** @type {ListedSnippet} */ (e.s).task?.file ?? TASKS_FILE : LAYOUT_FILE);

/** A task or .termilly.yml snippet copied as a new snippet, to change here. */
function copyAsSnippet() {
  const e = current();
  if (!e) return;
  newSnippet({ name: e.s.name, command: e.s.command, description: e.where === SNIPPET_SCOPE.task ? undefined : e.s.description, ...kindFields(e.s) });
}

// ---- Opening and closing ----

/** Opens the window, on a given snippet (by id), a new one, or the first. */
on(EVENTS.openSnippets, options => openSnippetsWindow(options));

/** The way to this window at the end of both snippet lists: the shell's `snippet:` list and the Chat view's saved prompts. */
export const MANAGE_SNIPPETS = 'Manage snippets';

/** @param {{ id?: string | null, create?: boolean }} [options] */
export function openSnippetsWindow({ id = null, create = false } = {}) {
  closeAll();
  if (isDetached(WINDOW_KEY)) {
    // Already open in its own window: that comes to the front, on what was asked for (asking about changes first).
    focusWindow(WINDOW_KEY);
    if (create) newSnippet(); else if (id) go(id);
    return;
  }
  // Laid out over the page but not shown there: it opens in a window of its own, at that size (or its last place).
  layer.hidden = false;
  layer.style.visibility = HIDDEN;
  searchEl.value = '';
  place = PLACE.all;
  draft = null;
  selectedId = null;
  editEl.innerHTML = '';
  kind = kindToOpen(id);
  renderList();
  if (create) newSnippet();
  else {
    select(id ?? shown[0]?.s.id ?? null);
    if (!shown.length) renderEditor();
  }
  keepOpen(true);
  // What has the keyboard once it's open: what's edited, else the search.
  focusOnOpen = /** @type {HTMLElement | null} */ (id || create ? editEl.querySelector('[name="command"], [name="name"]') : null) ?? searchEl;
  // Where there are no windows of its own (macOS for now), over the page as before.
  if (!detachSnippets()) {
    layer.style.visibility = '';
    focusOnOpen.focus();
  }
}

/**
 * The tab the window opens on: the asked-for snippet's, else the focused terminal's (prompts for an agent's).
 * @param {string | null} id
 */
function kindToOpen(id) {
  const asked = id ? bothKinds().find(e => e.s.id === id) : null;
  if (asked) return kindOf(asked.s);
  const tab = focusedTab();
  return kindFor(tab ? runningAgent(tab) : null);
}

/** What gets the keyboard once the window has opened in its own window. */
/** @type {HTMLElement | null} */
let focusOnOpen = null;

/** The layer's visibility while the window is laid out there on its way into a window of its own. */
const HIDDEN = 'hidden';

/**
 * Closes the window; changes not saved are asked about first.
 * @param {{ force?: boolean }} [options]
 */
export async function closeSnippetsWindow({ force = false } = {}) {
  if (!isOpen() || (!force && !(await leave()))) return;
  if (isDetached(WINDOW_KEY)) {
    closeWindow(WINDOW_KEY, { quiet: true });
    backInLayer();
  }
  closed();
}

/**
 * Whether it's open, kept for the next start (it opens again after a restart).
 * @param {boolean} open
 */
function keepOpen(open) {
  if (state.snippetsWindow.open === open) return;
  state.snippetsWindow.open = open;
  persist();
}

/** At start: open again if it was open when Termilly closed. */
export function initSnippetsWindow() {
  if (state.snippetsWindow.open) openSnippetsWindow();
}

/** Shut, its window gone: back in its place in the page, hidden, nothing being edited. */
function closed() {
  keepOpen(false);
  layer.hidden = true;
  layer.style.visibility = '';
  draft = null;
  editEl.innerHTML = '';
  restoreFocus();
}

export const toggleSnippetsWindow = () => (isDetached(WINDOW_KEY) ? focusWindow(WINDOW_KEY)
  : isOpen() ? closeSnippetsWindow() : openSnippetsWindow());

/**
 * Always in a window of its own, where it opened last (else where it's laid out over the page); its header is the
 * window's title bar, with no Return: it's never back over the page. Close and Alt+F4 ask about changes not saved, as
 * its own Close does. False when no window could be opened.
 */
function detachSnippets() {
  const close = () => closeSnippetsWindow();
  return detach(WINDOW_KEY, {
    el: box, title: NAME, askClose: close, close, header: head, remember: true, returnable: false,
    // The first time ever: over the main window's middle, most of its size (then wherever it was last).
    firstPlace: overTheMiddle(),
    // Its window gone without asking (Termilly closing): shut.
    onClosed: () => {
      backInLayer();
      closed();
    },
    onMoved: () => {
      layer.hidden = true;
      layer.style.visibility = '';
      (focusOnOpen ?? searchEl).focus();
    },
  });
}

/** How much of the main window the Snippets window takes the first time it opens. */
const FIRST_SHARE = 0.8;

/** Over the main window's middle, FIRST_SHARE of its size (screen and page pixels, as window.open takes them). */
function overTheMiddle() {
  const w = Math.round(innerWidth * FIRST_SHARE), h = Math.round(innerHeight * FIRST_SHARE);
  return { x: Math.round(screenX + (innerWidth - w) / 2), y: Math.round(screenY + (innerHeight - h) / 2), w, h };
}

/** Back in its place in the page, from its window. */
function backInLayer() {
  layer.append(box);
}

// Snippets changed somewhere else (a workspace's layout file, Settings, an edit from the run form).
on(EVENTS.snippets, () => {
  if (!isOpen() || saving) return;
  renderList();
  if (!current()) select(shown[0]?.s.id ?? null);
});
// The focused terminal moved to another repository: its snippets.
on(EVENTS.workspaces, () => { if (isOpen() && !saving) renderList(); });

// ---- Mouse and keys ----

box.addEventListener('click', e => {
  const tab = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-kind]'));
  if (tab) { showKind(/** @type {string} */ (tab.dataset.kind)); return; }
  const placeButton = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-place]'));
  if (placeButton) { showPlace(/** @type {string} */ (placeButton.dataset.place)); return; }
  const sw = /** @type {HTMLElement | null} */ (targetOf(e).closest(SWITCH));
  if (sw && editEl.contains(sw)) { flip(sw); return; }
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest('.sn-row'));
  if (row) { go(/** @type {string} */ (row.dataset.id), { focusList: true }); return; }
  const actionEl = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-sw]'));
  const action = actionEl?.dataset.sw;
  if (action === ACTION.addValue && actionEl) addValue(actionEl);
  if (action === ACTION.cancel) cancel();
  if (action === ACTION.close) closeSnippetsWindow();
  if (action === ACTION.new) newSnippet();
  else if (action === ACTION.delete) remove();
  if (action === ACTION.save) save();
  if (action === ACTION.duplicate) duplicate();
  if (action === ACTION.run) run();
  if (action === ACTION.openFile) openFile();
  if (action === ACTION.copy) copyAsSnippet();
});
layer.addEventListener('mousedown', e => {
  if (e.target === layer) closeSnippetsWindow();
});

// Searching narrows the list; the snippet on screen stays there even when it no longer matches.
searchEl.addEventListener('input', renderList);

/** @param {number} by */
function step(by) {
  if (!shown.length) return;
  const at = shown.findIndex(e => e.s.id === selectedId);
  go(shown[Math.max(0, Math.min(shown.length - 1, at + by))].s.id);
}

searchEl.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); listEl.focus(); if (e.key === 'ArrowDown') step(1); }
  else if (e.key === 'Escape' && searchEl.value) {
    e.preventDefault();
    searchEl.value = '';
    renderList();
  }
});
/** Whether the snippet on screen is in the list as it's shown: a search or a place can hide it, and Enter and Delete
 * there act only on a row you can see. */
const selectedShown = () => shown.some(e => e.s.id === selectedId);

listEl.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); }
  else if (e.key === 'Enter') { e.preventDefault(); if (selectedShown()) run(); }
  else if (e.key === 'Delete') { e.preventDefault(); if (selectedShown()) remove(); }
});

// Keys in the window stay in it (no app shortcuts, no terminal); Escape closes it, Ctrl+S saves, Ctrl+N makes a
// snippet.
box.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    e.preventDefault();
    closeSnippetsWindow();
  } else if (e.ctrlKey && !e.shiftKey && e.code === KEY.save) {
    e.preventDefault();
    if (!(/** @type {HTMLButtonElement | null} */ (editEl.querySelector(`[data-sw="${ACTION.save}"]`)))?.disabled) save();
  } else if (e.ctrlKey && !e.shiftKey && e.code === KEY.newSnippet) {
    e.preventDefault();
    newSnippet();
  }
  e.stopPropagation();
});

openButton.addEventListener('click', () => toggleSnippetPick());

// Its title bar starts with the toolbar button's icon, as a window's does.
$('.sw-icon').innerHTML = /** @type {Element} */ (openButton.firstElementChild).outerHTML;
