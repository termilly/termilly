// @ts-check
// The Quick bar's snippet picker, from + › Snippet (js/quickbar.js): a find box with the keyboard in it, then every
// snippet under a heading for where it comes from (this computer, the repository of the terminal in front, its
// .termilly.yml, its VS Code tasks), each with its source's icon and the command it runs on a second line. A click adds
// a snippet to the Quick bar, or takes it off when it's on (ticked); the list stays open, so several go in a row. The
// find box stays put and the list scrolls under it.

import { on, EVENTS, QUICK_KIND } from './store.js';
import { openPopover, closePopover, isOpen, placeAgain } from './popups.js';
import { escapeHtml, ICONS } from './ui.js';
import { fuzzyMatch, markMatch } from './fuzzy.js';
import { find, field, targetOf } from './dom.js';
import { walkList, markRow } from './listcursor.js';
import { allSnippets, scopeLabel } from './snippets.js';
import { SOURCE, LAYOUT_FILE } from './reposnippets.js';

/** @typedef {import('./snippets.js').Snippet} Snippet */
/** @typedef {{ kind: string, id: string, scope?: string }} SnippetButton the Quick bar's button for a snippet */

const ROW = '.qs-row';
const SELECTED = 'sel';
const PICKER = 'Add a snippet to the Quick bar';

/** Each source in the order listed, with its icon; a repository's heading is its folder's name. */
const SOURCES = /** @type {const} */ ([
  [SOURCE.global, 'This computer', ICONS.snippet],
  [SOURCE.repo, '', ICONS.folder],
  [SOURCE.shared, LAYOUT_FILE, ICONS.folder],
  [SOURCE.task, 'VS Code tasks', ICONS.task],
]);

/** A snippet's icon, by where it comes from: on its row here and on its Quick bar button. @param {string | undefined} scope */
export const snippetIcon = scope => SOURCES.find(([source]) => source === scope)?.[2] ?? ICONS.snippet;

const pop = document.createElement('section');
pop.className = 'popover qs-pop';
pop.hidden = true;
pop.setAttribute('aria-label', PICKER);
pop.innerHTML = `<div class="bp-search">${ICONS.search}<input type="text" spellcheck="false" autocomplete="off" placeholder="Find a snippet" aria-label="Find a snippet"></div>
  <div class="qs-list" role="listbox" aria-label="Snippets"></div>`;
const input = field(pop, 'input');
const listEl = find(pop, '.qs-list');

/**
 * The snippets shown, in their order, the row picked, and what the Quick bar is asked (passed in by js/quickbar.js).
 * @type {{ shown: Snippet[], cursor: number, isOn: (s: SnippetButton) => boolean, toggle: (s: SnippetButton) => void }}
 */
const list = { shown: [], cursor: 0, isOn: () => false, toggle: () => {} };

/** @param {Snippet} s @returns {SnippetButton} */
const buttonOf = s => ({ kind: QUICK_KIND.snippet, id: s.name, scope: s.scope });

/** @param {Snippet} s @param {string} q */
function rowHtml(s, q) {
  const i = list.shown.indexOf(s);
  const ticked = list.isOn(buttonOf(s));
  // As the Snippets list in the title bar has it (css/statusbar.css): the name, then the command, cut short; the whole
  // command and the description in the tooltip.
  const tip = `${s.command}${s.description ? `
${s.description}` : ''}`;
  return `<div class="menu-row qs-row${i === list.cursor ? ` ${SELECTED}` : ''}" data-i="${i}" role="option" aria-selected="${ticked}" title="${escapeHtml(tip)}">
    <span class="sp-text"><span class="sp-name">${markMatch(s.name, q, escapeHtml)}</span><code class="sp-cmd">${markMatch(s.command, q, escapeHtml)}</code></span>
    <span class="qs-tick">${ticked ? ICONS.tick : ''}</span></div>`;
}

/** The snippets that match, under a heading for each source (a repository's by its folder). @param {string} q */
function groups(q) {
  const all = allSnippets().filter(s => !q || !!fuzzyMatch(q, `${s.name} ${s.command}`));
  return SOURCES.map(([source, label]) => {
    const group = all.filter(s => s.scope === source);
    return { label: label || (group[0] ? scopeLabel(group[0]) : ''), repo: source === SOURCE.repo, group };
  }).filter(g => g.group.length);
}

function render() {
  if (!isOpen(pop)) return;
  const q = input.value.trim();
  const found = groups(q);
  list.shown = found.flatMap(g => g.group);
  list.cursor = Math.min(list.cursor, Math.max(0, list.shown.length - 1));
  listEl.innerHTML = found.map(g => `<div class="dc-head qs-head">${escapeHtml(g.label)}${g.repo ? '<span class="dc-count">repository</span>' : ''}</div>${g.group.map(s => rowHtml(s, q)).join('')}`).join('')
    || `<div class="dc-empty">${q ? 'Nothing matches.' : 'No snippets yet.'}</div>`;
  placeAgain(pop);
}

/**
 * Shows the picker beside the + menu's Snippet row, as its submenu. Whether a snippet is on the Quick bar, and adding
 * or taking it off, are the Quick bar's, passed in.
 * @param {HTMLElement} row
 * @param {{ side: 'left' | 'right', isOn: (s: SnippetButton) => boolean, toggle: (s: SnippetButton) => void }} options
 */
export function openSnippetPicker(row, { side, isOn, toggle }) {
  if (isOpen(pop)) closePopover(pop);
  Object.assign(list, { cursor: 0, isOn, toggle });
  input.value = '';
  openPopover(pop, row, { side, dynamic: true, nested: true });
  render();
  input.focus();
}

/** Adds the snippet at `i`, or takes it off; the list stays open. @param {number} i */
function toggleAt(i) {
  const s = list.shown[i];
  if (!s) return;
  list.cursor = i;
  list.toggle(buttonOf(s));
  render();
}

/** @param {number} i */
function pick(i) {
  list.cursor = i;
  markRow(/** @type {NodeListOf<HTMLElement>} */ (pop.querySelectorAll(ROW)), i, SELECTED);
}

input.addEventListener('input', () => {
  list.cursor = 0;
  render();
});
walkList({ input, list: pop, row: ROW, cursor: () => list.cursor, count: () => list.shown.length, pick, enter: toggleAt });
// The find box keeps the keyboard.
pop.addEventListener('mousedown', e => {
  if (targetOf(e).closest(ROW)) e.preventDefault();
});
pop.addEventListener('click', e => {
  const row = /** @type {HTMLElement | null} */ (targetOf(e).closest(ROW));
  if (row) toggleAt(Number(row.dataset.i));
});

// A snippet saved, removed or renamed, or another terminal in front or another folder (its repository's): the open
// list shows it.
for (const event of [EVENTS.settings, EVENTS.tab, EVENTS.snippets, EVENTS.focus, EVENTS.cwd]) on(event, render);
globalThis.addEventListener('resize', () => { if (isOpen(pop)) placeAgain(pop); });
