// @ts-check
// The snippets list, as VS Code's quick pick: the snippets button (or the palette, a terminal's menu, its shortcut)
// opens a search box under it with the keyboard in it, and below it this repository's snippets, this computer's and
// the repository's VS Code tasks, each group with the file it comes from, the last run first. Typing searches names,
// commands and descriptions. Enter runs the picked one in the focused terminal (a task in a new terminal, as VS Code
// does), Alt+Enter types it without Enter, Ctrl+Enter runs it in a new terminal. With nothing matching, Enter saves
// what was typed as a new snippet. A snippet with something to fill in opens its command under the list, with a gap to
// type in for each value (js/snippetgaps.js); Escape goes back to the list.

import { state, on, emit, runningAgent, EVENTS } from './store.js';
import { kindFor, kindOf, isPrompt, leftOutNote, SNIPPET_KIND } from './snippetkinds.js';
import { focusedTab } from './panes.js';
import { openPopover, closePopover, placeAgain, SIDE } from './popups.js';
import { hereDoc } from './windows.js';
import { escapeHtml, ICONS } from './ui.js';
import { fuzzyMatch, highlightPositions } from './fuzzy.js';
import { byId, find, field, targetOf } from './dom.js';
import { globalSnippets, editSnippet, THIS_COMPUTER } from './snippets.js';
import { SOURCE, REPO_FILE, LAYOUT_FILE, taskFiles, repoOfTab, repoSnippets, folderOfTab, loadRepo } from './reposnippets.js';
import { runAny, RUN_MODE } from './taskrun.js';
import { cursorAfterKey, markRow } from './listcursor.js';
import { gapsIn } from './snippetgaps.js';

/** @typedef {import('./reposnippets.js').ListedSnippet} ListedSnippet */
/** @typedef {{ key: string, title: string, file: string, rows: ListedSnippet[], empty?: string }} Group */
/**
 * Picking a snippet instead of running it (the Schedules window's): what's on offer, the one picked so far, and what
 * takes the pick.
 * groups is read at each redraw, so a snippet changed meanwhile shows as it is.
 * @typedef {{ groups: () => Group[], current: string, onPick: (name: string) => void }} PickFor
 */

const EDIT_ICON = ICONS.rename;
const NEW_TERMINAL_ICON = ICONS.terminal;
/** The row's buttons and the footer's (data-sp). */
const ACT = Object.freeze({ edit: 'edit', newTerminal: 'new-terminal', create: 'new', manage: 'manage' });
/** Where the list opens when the title bar's button isn't shown: under the top of the window, in the middle. */
const FALLBACK_TOP = 44;
const WIDTH = 560;
const ROW = '.sp-row';
const SELECTED = 'sel';
/** The row whose values are being filled in, and the list while they are: its key hints say what Enter does there. */
const PICKED = 'picked';
const ASKING = 'sp-asking';
/** The title bar's button the list opens under. */
export const SNIPPETS_BUTTON = 'snippets-button';

const pop = document.createElement('section');
pop.className = 'popover sp-pop';
pop.hidden = true;
pop.innerHTML = `
  <div class="bp-search">${ICONS.search}<input type="text" spellcheck="false" autocomplete="off" placeholder="Search snippets and tasks"></div>
  <div class="sp-list" role="listbox"></div>
  <div class="sp-ask" hidden></div>
  <div class="sp-foot">
    <span class="sp-run"><kbd>Enter</kbd> run</span><span class="sp-run"><kbd>Alt</kbd>+<kbd>Enter</kbd> type only</span><span class="sp-run"><kbd>Ctrl</kbd>+<kbd>Enter</kbd> new terminal</span>
    <span class="sp-pick"><kbd>Enter</kbd> pick</span>
    <span class="spacer"></span>
    <button class="sp-run" data-sp="${ACT.create}">New</button><button class="sp-run" data-sp="${ACT.manage}">Manage</button>
  </div>`;

const input = field(pop, 'input');
const listEl = find(pop, '.sp-list');
const gaps = gapsIn(find(pop, '.sp-ask'), {
  close: () => closePopover(pop),
  changed: asking => {
    pop.classList.toggle(ASKING, asking);
    render();
  },
});

/**
 * What the list shows, flat in its order, the row picked, and whether it's open.
 * @type {{ shown: ListedSnippet[], cursor: number, open: boolean, for: PickFor | null }}
 */
const pick = { shown: [], cursor: 0, open: false, for: null };
/** The class of the list while it picks instead of runs: its run hints and buttons hide. */
const PICKING = 'sp-picking';

/**
 * Newest run first; those never run keep the file's order.
 * @param {ListedSnippet[]} rows
 */
function byUse(rows) {
  const used = state.settings.data.snippetUsed ?? {};
  return [...rows].sort((a, b) => (used[b.id] ?? 0) - (used[a.id] ?? 0));
}

/**
 * The groups for the focused terminal: its repository's (when it's in one), this computer's, the repository's tasks.
 * An agent's terminal is offered prompts, a shell's commands (snippetkinds.js).
 */
function groups() {
  if (pick.for) return pick.for.groups();
  const tab = focusedTab();
  const repo = repoOfTab(tab);
  const kind = kindFor(tab ? runningAgent(tab) : null);
  const prompts = kind === SNIPPET_KIND.prompt;
  const ofKind = (/** @type {ListedSnippet[]} */ rows) => byUse(rows.filter(s => kindOf(s) === kind));
  /** @type {Group[]} */
  const list = [];
  if (repo) {
    list.push({
      key: SOURCE.repo, title: 'This repo', file: REPO_FILE, rows: ofKind([...repo.snippets, ...repo.shared]),
      empty: `No ${prompts ? 'prompts' : 'snippets'} in this repo yet. New keeps them in <code>${REPO_FILE}</code>, shared with everyone who clones it.`,
    });
  }
  list.push({ key: SOURCE.global, title: 'This computer', file: '', rows: ofKind(globalSnippets()) });
  if (repo?.tasks.length && !prompts) list.push({ key: SOURCE.task, title: 'VS Code tasks', file: taskFiles(repo.allTasks), rows: byUse(repo.tasks) });
  return list;
}

/** The line under an agent's list that says its terminal's commands are left out (nothing when none are). */
function leftOutHtml() {
  if (pick.for) return '';
  const tab = focusedTab();
  const note = leftOutNote(kindFor(tab ? runningAgent(tab) : null), [...repoSnippets(repoOfTab(tab)), ...globalSnippets()]);
  return note ? `<div class="sp-note">${note}</div>` : '';
}

/**
 * @param {string} text
 * @param {string} q
 */
function marked(text, q) {
  const m = q ? fuzzyMatch(q, text) : null;
  return m ? highlightPositions(text, m.positions, escapeHtml) : escapeHtml(text);
}

/**
 * @param {ListedSnippet} s
 * @param {number} i
 * @param {string} q
 */
function rowHtml(s, i, q) {
  const meta = s.scope === SOURCE.shared ? LAYOUT_FILE : s.scope === SOURCE.task ? s.description ?? '' : '';
  return `<div class="sp-row${i === pick.cursor ? ` ${SELECTED}` : ''}${s.id === gaps.asking() ? ` ${PICKED}` : ''}" data-i="${i}" role="option" title="${escapeHtml(`${s.command}${s.description ? `\n${s.description}` : ''}`)}">
    <span class="sp-text"><span class="sp-name">${marked(s.name, q)}</span><code class="sp-cmd">${marked(s.command, q)}</code></span>
    ${meta ? `<span class="sp-meta">${escapeHtml(meta)}</span>` : ''}
    ${pick.for ? '' : `<span class="sp-acts">${s.task || s.scope === SOURCE.shared ? '' : `<button data-sp="${ACT.edit}" title="Edit">${EDIT_ICON}</button>`}${isPrompt(s) ? '' : `<button data-sp="${ACT.newTerminal}" title="Run in a new terminal (Ctrl+Enter)">${NEW_TERMINAL_ICON}</button>`}</span>`}
  </div>`;
}

/**
 * @param {ListedSnippet} s
 * @param {string} q
 */
const matches = (s, q) => !q || !!fuzzyMatch(q, `${s.name} ${s.command} ${s.description ?? ''}`);

/** A match in the name ranks above any in the command or description. */
const NAME_BONUS = 1000;

/**
 * How well a row matches what's typed (higher is better).
 * @param {ListedSnippet} s
 * @param {string} q
 */
function rank(s, q) {
  const name = fuzzyMatch(q, s.name);
  return name ? NAME_BONUS + name.score : fuzzyMatch(q, `${s.command} ${s.description ?? ''}`)?.score ?? -Infinity;
}

/**
 * The groups with the rows that match: while searching, the best match first, in its group, and that group first.
 * @param {string} q
 */
function matching(q) {
  const list = groups().map(g => ({ ...g, rows: g.rows.filter(s => matches(s, q)) }));
  if (!q) return list;
  const best = (/** @type {ListedSnippet[]} */ rows) => Math.max(...rows.map(s => rank(s, q)));
  for (const g of list) g.rows.sort((a, b) => rank(b, q) - rank(a, q));
  return list.sort((a, b) => best(b.rows) - best(a.rows));
}

function render() {
  if (!pick.open) return;
  const q = input.value.trim();
  let html = '';
  pick.shown = [];
  for (const g of matching(q)) {
    const rows = g.rows;
    if (!rows.length && (q || !g.empty)) continue;
    html += `<div class="sp-group"><span>${escapeHtml(g.title)}</span>${g.file ? `<code>${escapeHtml(g.file)}</code>` : ''}</div>`;
    if (!rows.length) html += `<div class="sp-empty">${g.empty}</div>`;
    for (const s of rows) html += rowHtml(s, pick.shown.push(s) - 1, q);
  }
  pick.cursor = Math.min(pick.cursor, Math.max(0, pick.shown.length - 1));
  if (!pick.shown.length && pick.for) html += '<div class="sp-empty">No snippet matches.</div>';
  else if (!pick.shown.length) {
    html += q ?`<div class="sp-empty">No snippet or task matches. <b>Enter</b> saves “${escapeHtml(q)}” as a new snippet.</div>`
      : '<div class="sp-empty">No snippets yet. Make one with New, or use “Save the last command as a snippet” in a terminal’s menu.</div>';
  }
  listEl.innerHTML = html + leftOutHtml();
  listEl.querySelector(`${ROW}.${SELECTED}`)?.scrollIntoView({ block: 'nearest' });
  placeAgain(pop);
}

/**
 * Runs a row and closes the list, once what it asks for is filled in there.
 * @param {number} i
 * @param {string} mode
 */
function run(i, mode) {
  const s = pick.shown[i];
  if (!s) return;
  const picking = pick.for;
  if (picking) {
    closePopover(pop);
    picking.onPick(s.name);
    return;
  }
  const asker = gaps.askerFor(s);
  void runAny(s, mode, asker).finally(asker.done);
}

/** @param {{ id?: string, create?: boolean }} options */
function manage(options) {
  closePopover(pop);
  setTimeout(() => emit(EVENTS.openSnippets, options));
}

input.addEventListener('input', () => {
  gaps.drop();
  pick.cursor = 0;
  render();
});

input.addEventListener('keydown', e => {
  const next = cursorAfterKey(pick.cursor, pick.shown.length, e.key);
  if (next !== null) {
    e.preventDefault();
    // Only the mark moves: drawing the list again and placing it again on every key made it flash.
    pick.cursor = next;
    markRow(/** @type {NodeListOf<HTMLElement>} */ (listEl.querySelectorAll(ROW)), next, SELECTED);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const q = input.value.trim();
    if (!pick.shown.length) {
      if (!q || pick.for) return;
      closePopover(pop);
      const tab = focusedTab();
      setTimeout(() => editSnippet({ command: q, kind: kindFor(tab ? runningAgent(tab) : null) }));
      return;
    }
    run(pick.cursor, e.ctrlKey ? RUN_MODE.newTerminal : e.altKey ? RUN_MODE.typeOnly : RUN_MODE.focused);
  }
});

pop.addEventListener('mousedown', e => {
  // The search box keeps the keyboard.
  if (targetOf(e).closest(`${ROW}, button`)) e.preventDefault();
});

pop.addEventListener('click', e => {
  const button = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-sp]'));
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
  const i = Number(row?.dataset.i ?? -1);
  const act = button?.dataset.sp;
  if (act === ACT.create) return manage({ create: true });
  if (act === ACT.manage) return manage({ id: pick.shown[pick.cursor]?.id });
  if (act === ACT.edit) return manage({ id: pick.shown[i]?.id });
  if (row) run(i, act === ACT.newTerminal ? RUN_MODE.newTerminal : RUN_MODE.focused);
});

pop.addEventListener('mousemove', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
  const i = Number(row?.dataset.i ?? -1);
  if (row && i !== pick.cursor) {
    pick.cursor = i;
    for (const r of listEl.querySelectorAll(ROW)) r.classList.toggle(SELECTED, r === row);
  }
});

on(EVENTS.snippets, render);

/**
 * Opens the list against anchor, in the window anchor is in (the Schedules window may be one of its own), to run or to
 * pick. The row picked before is the one selected.
 * @param {HTMLElement | { x: number, y: number }} anchor
 * @param {PickFor | null} picking
 * @param {Document} [doc] the window's document anchor is in
 */
function open(anchor, picking, doc = document) {
  if (!pop.isConnected || pop.ownerDocument !== doc) doc.body.append(pop);
  input.value = '';
  // Open once it's placed: placing it closes it first when it was open, and that says it's shut.
  const onClose = () => { pick.open = false; pick.for = null; pop.classList.remove(PICKING); gaps.drop(); };
  const back = () => {
    if (!gaps.asking()) return false;
    gaps.drop();
    input.focus();
    return true;
  };
  // Picking, the keyboard goes back to what opened it (the Schedules form's button), not to a terminal.
  const button = picking ? /** @type {HTMLElement} */ (anchor) : null;
  openPopover(pop, anchor, { side: SIDE.below, dynamic: true, onClose, back, refocus: button ? () => { if (button.isConnected) button.focus(); } : undefined });
  Object.assign(pick, { cursor: 0, open: true, for: picking });
  pop.classList.toggle(PICKING, !!picking);
  render();
  const at = picking ? pick.shown.findIndex(s => s.name === picking.current) : -1;
  if (at > 0) {
    pick.cursor = at;
    render();
  }
  input.focus();
}

/**
 * Snippets as the pick list groups them: by where each is kept (this computer, or a repository and its file), the
 * last run first.
 * @param {ListedSnippet[]} snippets
 * @returns {Group[]}
 */
export function groupsOf(snippets) {
  /** @type {Map<string, Group>} */
  const found = new Map();
  for (const s of snippets) {
    const repo = s.scope !== SOURCE.global;
    const title = repo ? s.root?.split(/[\\/]/).filter(Boolean).pop() ?? 'Repo' : THIS_COMPUTER;
    const file = !repo ? '' : s.scope === SOURCE.shared ? LAYOUT_FILE : REPO_FILE;
    const key = `${repo ? s.root ?? '' : ''}\n${file}`;
    if (!found.has(key)) found.set(key, { key, title, file, rows: [] });
    found.get(key)?.rows.push(s);
  }
  return [...found.values()].map(g => ({ ...g, rows: byUse(g.rows) }));
}

/**
 * Opens the list to pick a snippet (the Schedules window's): Enter or a click picks one, nothing runs.
 * @param {HTMLElement} anchor
 * @param {PickFor} picking
 */
export const pickSnippet = (anchor, picking) => open(anchor, picking, anchor.ownerDocument);

/** Opens the list under the snippets button (or near the top of the window when it isn't shown). */
export function openSnippetPick() {
  const button = byId(SNIPPETS_BUTTON);
  // Without the title bar's button, it opens in the window the user is in, in the middle of that one.
  const doc = button.offsetParent ? document : hereDoc();
  const width = (doc.defaultView ?? window).innerWidth;
  const anchor = button.offsetParent ? button : { x: Math.max(0, (width - WIDTH) / 2), y: FALLBACK_TOP };
  open(anchor, null, doc);
  // Read again: the repository's files may have changed while nothing watched them (a network share).
  loadRepo(folderOfTab(focusedTab()));
}

/** Opens the list, or closes it when it's open (the title bar's button). */
export const toggleSnippetPick = () => (pick.open && !pick.for ? closePopover(pop) : openSnippetPick());

/** Closes the list when it's picking for the Schedules window (that window closed). */
export function endSnippetPick() {
  if (pick.for) closePopover(pop);
}

