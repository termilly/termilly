// @ts-check
// The list of branches a new worktree starts from (research/mockups/worktree-branch-buttons): a find box with the keys
// in it, Local and Remote tabs (Ctrl+Tab switches), and the branch checked out first. It opens beside a row: the + menu's,
// whose second worktree button opens the terminal from the branch picked, and the workspace menu's Worktrees start from.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { openPopover, closePopover, placeAgain, SIDE } from './popups.js';
import { escapeHtml, highlight, formatWhen, ICONS } from './ui.js';
import { find, field, targetOf } from './dom.js';
import { TAB, tabOf, listRows } from './branchlistrules.js';
import { CHECKED_OUT } from './newworkspacerules.js';
import { BRANCH_LIST } from './branchpicker.js';

/** @typedef {import('./gitsearch.js').Branch} Branch */

const ROW = '.bp-row';
/** @type {Readonly<Record<string, string>>} */
const TAB_LABEL = Object.freeze({ [TAB.local]: 'Local', [TAB.remote]: 'Remote' });
const CHECKED_OUT_LABEL = 'The branch checked out';
/** The tick on the pick, drawn at the size it shows (12px). */
const CHECK = '<svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.5 2.5 4.5-5"/></svg>';

/**
 * Where the list opens and what a pick does.
 * @typedef {{ root: string, picked: string, onPick: (base: string) => void, side?: 'right' | 'left' | 'below', onClose?: () => void }} BranchListOptions
 * What git listed, the tab open, the rows' values in order, the one under the cursor and the branch checked out.
 * @typedef {{ branches: Branch[], tab: string, values: string[], cursor: number, current: string }} ListView
 */

/**
 * Opens the list beside a row and returns it; its branches arrive after it shows.
 * @param {HTMLElement} anchor
 * @param {BranchListOptions} options picked: a branch's name, or '' (CHECKED_OUT) for the branch checked out
 */
export function openBranchList(anchor, { root, picked, onPick, side = SIDE.right, onClose }) {
  const pop = document.createElement('section');
  pop.className = 'popover bp-pop bl-pop';
  pop.innerHTML = `
    <div class="bp-search">${ICONS.search}<input type="text" spellcheck="false" autocomplete="off" placeholder="Find a branch" aria-label="Find a branch"></div>
    <div class="bl-tabs" role="tablist">${Object.values(TAB).map(t => `<button role="tab" data-tab="${t}" tabindex="-1">${TAB_LABEL[t]}</button>`).join('')}</div>
    <div class="bp-list" role="listbox"><div class="bp-empty">Loading</div></div>`;
  const input = field(pop, 'input');
  const listEl = find(pop, BRANCH_LIST);
  /** @type {ListView} */
  const view = { branches: [], tab: TAB.local, values: [], cursor: 0, current: '' };
  const draw = () => drawList(pop, view, picked);
  /** @param {number} i */
  const choose = i => {
    const value = view.values[i];
    if (value === undefined) return;
    closePopover(pop);
    onPick(value);
  };
  /** @param {string} tab */
  const showTab = tab => {
    view.tab = tab;
    view.cursor = 0;
    draw();
  };

  input.addEventListener('input', () => { view.cursor = 0; draw(); });
  input.addEventListener('keydown', e => keyDown(e, { view, draw, choose, showTab, close: () => closePopover(pop) }));
  listEl.addEventListener('click', e => {
    const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
    if (row) choose(Number(row.dataset.i));
  });
  find(pop, '.bl-tabs').addEventListener('click', e => {
    const tab = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-tab]'))?.dataset.tab;
    if (tab) showTab(tab);
    input.focus();
  });
  // The find box keeps the keys.
  pop.addEventListener('mousedown', e => { if (targetOf(e) !== input) e.preventDefault(); });

  openPopover(pop, anchor, { side, nested: true, dynamic: true, onClose });
  input.focus();
  void request(PAGE.gitviewBranches, { root }).then(m => {
    view.branches = !m.error && Array.isArray(m.data) ? m.data : [];
    view.current = view.branches.find(b => b.current && !b.remote)?.name ?? '';
    view.tab = tabOf(picked, view.branches);
    draw();
  });
  return pop;
}

/**
 * Draws the open tab's rows, the pick ticked and the cursor's row marked.
 * @param {HTMLElement} pop
 * @param {ListView} view
 * @param {string} picked
 */
function drawList(pop, view, picked) {
  for (const b of pop.querySelectorAll('[data-tab]')) b.classList.toggle('on', /** @type {HTMLElement} */ (b).dataset.tab === view.tab);
  const listEl = find(pop, BRANCH_LIST);
  const query = field(pop, 'input').value;
  const q = query.trim().toLowerCase();
  const rows = listRows({ branches: view.branches, tab: view.tab, query });
  view.values = [...(rows.checkedOut ? [CHECKED_OUT] : []), ...rows.branches.map(b => b.name)];
  view.cursor = Math.min(view.cursor, Math.max(0, view.values.length - 1));
  const when = new Map(rows.branches.map(b => [b.name, b.date ? formatWhen(Date.parse(b.date)) : '']));
  listEl.innerHTML = view.values.length ? view.values.map((value, i) => `
    <div class="bp-row${i === view.cursor ? ' sel' : ''}" data-i="${i}" role="option" aria-selected="${value === picked}">
      <span class="bp-check">${value === picked ? CHECK : ''}</span>
      <span class="bp-name">${value === CHECKED_OUT ? CHECKED_OUT_LABEL : highlight(value, q)}</span>
      <span class="bp-meta">${escapeHtml(value === CHECKED_OUT ? view.current : when.get(value) ?? '')}</span></div>`).join('')
    : `<div class="bp-empty">${q ? `No branch matches “${escapeHtml(q)}”.` : `No ${TAB_LABEL[view.tab].toLowerCase()} branches.`}</div>`;
  listEl.querySelector(`[data-i="${view.cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  placeAgain(pop);
}

/**
 * The list's keys: Up and Down move, Enter picks, Ctrl+Tab switches tab, Left in an empty box goes back to the row.
 * @param {KeyboardEvent} e
 * @param {{ view: ListView, draw: () => void, choose: (i: number) => void, showTab: (tab: string) => void, close: () => void }} list
 */
function keyDown(e, { view, draw, choose, showTab, close }) {
  const input = /** @type {HTMLInputElement} */ (e.target);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    view.cursor = Math.max(0, Math.min(view.values.length - 1, view.cursor + (e.key === 'ArrowDown' ? 1 : -1)));
    draw();
  } else if (e.key === 'Enter') choose(view.cursor);
  else if (e.key === 'Tab' && e.ctrlKey) showTab(view.tab === TAB.local ? TAB.remote : TAB.local);
  else if (e.key === 'ArrowLeft' && !input.value) close();
  else return;
  e.preventDefault();
  e.stopPropagation();
}
