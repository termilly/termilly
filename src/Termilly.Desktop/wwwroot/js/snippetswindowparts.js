// @ts-check
// The Snippets window's markup (js/snippetswindow.js), in the Git window's look: the list's rows and the bar that
// picks where to look, the editor of a snippet saved here, and a task or .termilly.yml snippet shown as it is. Flat:
// one edged box (the text), plain rows under it, no cards or groups.

import { escapeHtml, ICONS } from './ui.js';
import { SNIPPET_KIND, kindOf } from './snippetkinds.js';
import {
  SNIPPET_SCOPE, SNIPPET_FIELD, IN_REPO, THIS_COMPUTER, SEND_NOW_LABEL, COMMAND_EXAMPLE, PROMPT_EXAMPLE, PROMPT_ROWS,
} from './snippets.js';
import { REPO_FILE } from './reposnippets.js';

/** @typedef {import('./reposnippets.js').ListedSnippet} ListedSnippet */
/** @typedef {import('./reposnippets.js').Repo} Repo */

/** The window's buttons (their data-sw). */
export const ACTION = Object.freeze({
  new: 'new', close: 'close', save: 'save', cancel: 'cancel', delete: 'delete', duplicate: 'duplicate', run: 'run',
  openFile: 'open-file', copy: 'copy', addValue: 'add-value',
});

/** Where the list looks: everywhere, the repository, this computer, or the repository's VS Code tasks (data-place). */
export const PLACE = Object.freeze({ all: 'all', repo: 'repo', computer: 'computer', tasks: 'tasks' });

/** The place's button in the bar, for those it holds; the repository's says its name. */
/** @type {Readonly<Record<string, string>>} */
const PLACE_LABEL = Object.freeze({ [PLACE.all]: 'All', [PLACE.computer]: THIS_COMPUTER, [PLACE.tasks]: 'VS Code tasks' });

/** What a VS Code task's row says on its right. */
const TASK_WORD = 'VS Code';

/** A command's text box is this many rows tall. */
const COMMAND_ROWS = 3;

/**
 * Which place a snippet kept at `where` is in.
 * @param {string} where
 */
export const placeOf = where => (where === SNIPPET_SCOPE.global ? PLACE.computer
  : where === SNIPPET_SCOPE.task ? PLACE.tasks : PLACE.repo);

/** Whether a snippet kept at `where` is changed in its file rather than here (a task, a .termilly.yml snippet). */
export const isFromFile = (/** @type {string} */ where) => where === SNIPPET_SCOPE.task || where === SNIPPET_SCOPE.shared;

/**
 * The bar over the list: All and each place that holds something, then how many are shown. With one place or none,
 * only the count.
 * @param {string[]} wheres where each snippet of the tab is kept
 * @param {string} on the place picked
 * @param {number} count
 * @param {Repo | null} repo
 */
export function placesHtml(wheres, on, count, repo) {
  const held = [PLACE.repo, PLACE.computer, PLACE.tasks].filter(p => wheres.some(w => placeOf(w) === p));
  const label = (/** @type {string} */ p) => (p === PLACE.repo ? repo?.name ?? 'This repo' : PLACE_LABEL[p]);
  const seg = held.length > 1 ? `<span class="seg sn-places" role="group" aria-label="Where">${[PLACE.all, ...held]
    .map(p => `<button class="${p === on ? 'on' : ''}" data-place="${p}" aria-pressed="${p === on}">${escapeHtml(label(p))}</button>`).join('')}</span>` : '';
  return `${seg}<span class="gw-issue-count">${count}</span>`;
}

/**
 * A row: the name with where it's kept on its right (a lock on what's changed in its file), the command under it.
 * @param {{ s: { id: string, name: string, command: string }, where: string }} e
 * @param {boolean} selected
 * @param {Repo | null} repo
 */
export function rowHtml(e, selected, repo) {
  const place = placeOf(e.where);
  const where = place === PLACE.tasks ? TASK_WORD : place === PLACE.computer ? THIS_COMPUTER : repo?.name ?? '';
  return `<div class="cw-row sn-row${selected ? ' selected' : ''}" role="option" data-id="${escapeHtml(e.s.id)}" aria-selected="${selected}">
      <span class="sn-row-top"><span class="sn-row-name">${escapeHtml(e.s.name || 'New snippet')}</span><span class="sn-where">${isFromFile(e.where) ? ICONS.lock : ''}${escapeHtml(where)}</span></span>
      <code class="sn-cmd">${escapeHtml(e.s.command.split('\n')[0] || ' ')}</code>
    </div>`;
}

/**
 * Where a snippet saved here is kept, said under its name.
 * @param {string} where
 * @param {Repo | null} repo
 */
export const whereLine = (where, repo) => (where.startsWith(IN_REPO)
  ? `${escapeHtml(repo?.name ?? 'This repo')} · <code>${REPO_FILE}</code>` : `${THIS_COMPUTER}, in every folder`);

/** The editor's switches, as a selector. */
export const SWITCH = '[role="switch"]';
/** Whether an element is one of the editor's switches. */
export const isSwitch = (/** @type {Element} */ el) => el.matches(SWITCH);
/** Whether a switch is on. */
export const switchOn = (/** @type {Element} */ el) => el.getAttribute('aria-checked') === String(true);
/** Turns a switch on or off. */
export const setSwitch = (/** @type {Element} */ el, /** @type {boolean} */ on) => el.setAttribute('aria-checked', String(on));

/**
 * A switch with the name the editor reads it by.
 * @param {string} name
 * @param {boolean} on
 * @param {string} label
 */
const switchHtml = (name, on, label) =>
  `<button type="button" class="switch" role="switch" name="${name}" aria-checked="${on}" aria-label="${escapeHtml(label)}"><span></span></button>`;

/**
 * A row under the text: a label on the left, the control on the right.
 * @param {string} label
 * @param {string} control
 * @param {string} [attrs]
 */
const fieldRow = (label, control, attrs = '') => `<div class="sn-frow"${attrs}><span class="sn-flabel">${label}</span>${control}</div>`;

/**
 * The head of the right side: the title (or the name to edit), a line under it, and the buttons.
 * @param {string} title
 * @param {string} sub
 * @param {string} buttons
 */
const headHtml = (title, sub, buttons) =>
  `<div class="sn-head"><div class="sn-head-text">${title}<div class="sn-sub" data-sub>${sub}</div></div><div class="sn-actions">${buttons}</div></div>`;

const button = (/** @type {string} */ action, /** @type {string} */ label, extra = '') => `<button class="btn small" data-sw="${action}"${extra}>${label}</button>`;
const runButton = `<button class="btn small primary sn-run" data-sw="${ACTION.run}"></button>`;

/**
 * The editor of a snippet saved here, or a new one: its name as the title, the text, the values it uses with Add
 * value, then its settings. Cancel and Save show once something changed (js/snippetswindow.js renderState).
 * @param {{ s: { name: string, command: string, description?: string | null, enter?: boolean, kind?: string | null }, where: string, isDraft?: boolean }} e
 * @param {Repo | null} repo
 */
export function formHtml(e, repo) {
  const { s, where } = e;
  const prompt = kindOf(s) === SNIPPET_KIND.prompt;
  const places = [...(repo ? [[`${IN_REPO}${repo.root}`, `This repo (${repo.name})`]] : []), [SNIPPET_SCOPE.global, THIS_COMPUTER]];
  return `${headHtml(`<input class="sn-name" name="${SNIPPET_FIELD.name}" value="${escapeHtml(s.name)}" placeholder="${prompt ? 'Name this prompt' : 'Name this command'}" spellcheck="false" aria-label="Name">`,
    e.isDraft ? 'New, not saved yet' : whereLine(where, repo),
    `${button(ACTION.cancel, 'Cancel', ' hidden')}${button(ACTION.duplicate, 'Duplicate', e.isDraft ? ' hidden' : '')}${button(ACTION.delete, e.isDraft ? 'Discard' : 'Delete')}${button(ACTION.save, 'Save', ` title="Save (Ctrl+S)"${e.isDraft ? '' : ' hidden'}`)}${runButton}`)}
    <div class="sn-body">
      <input type="hidden" name="${SNIPPET_FIELD.kind}" value="${kindOf(s)}">
      <textarea class="field snippet-command sn-text${prompt ? ' sn-prose' : ''}" name="${SNIPPET_FIELD.command}" rows="${prompt ? PROMPT_ROWS : COMMAND_ROWS}" spellcheck="false" placeholder="${escapeHtml(prompt ? PROMPT_EXAMPLE : COMMAND_EXAMPLE)}" aria-label="${prompt ? 'Prompt' : 'Command'}">${escapeHtml(s.command)}</textarea>
      <div class="sn-under"><span class="sn-uses" data-uses></span>${button(ACTION.addValue, 'Add value')}</div>
      <div class="sn-fields">
        ${fieldRow('Description', `<input class="field" name="${SNIPPET_FIELD.description}" value="${escapeHtml(s.description ?? '')}" placeholder="Optional" aria-label="Description">`)}
        ${fieldRow('Keep it in', `<select class="field" name="${SNIPPET_FIELD.where}" aria-label="Keep it in">${places.map(([v, l]) => `<option value="${escapeHtml(v)}"${v === where ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>`)}
        ${repo ? fieldRow('Only for me', `<span class="sn-hint">Keeps the file out of git</span>${switchHtml(SNIPPET_FIELD.onlyMe, repo.onlyMe, 'Only for me')}`, ' data-only-me') : ''}
        ${fieldRow(prompt ? SEND_NOW_LABEL : 'Press Enter after it', switchHtml(SNIPPET_FIELD.enter, s.enter !== false, prompt ? SEND_NOW_LABEL : 'Press Enter after it'))}
        ${fieldRow('Fill in what Termilly knows', `<span class="sn-hint" data-fill-names></span>${switchHtml(SNIPPET_FIELD.fill, false, 'Fill in what Termilly knows')}`, ' data-fill-row hidden')}
      </div>
    </div>`;
}

/**
 * A task or a .termilly.yml snippet, shown as it is: its command, what runs first and where, its file to open, a copy
 * to make here, and Run.
 * @param {ListedSnippet} s
 * @param {boolean} task
 * @param {string} file relative to the repository
 */
export function fileEntryHtml(s, task, file) {
  return `${headHtml(`<div class="sn-title">${escapeHtml(s.name)}</div>`,
    `${task ? 'VS Code task' : 'Listed in the workspace layout'} · <code>${escapeHtml(file)}</code>`,
    `${button(ACTION.copy, 'Copy as snippet')}${runButton}`)}
    <div class="sn-body">
      <pre class="sn-code">${escapeHtml(s.command)}</pre>
      ${task && s.task?.dependsOn.length ? `<p class="sn-dim">Runs ${s.task.dependsOn.map(d => `<code>${escapeHtml(d)}</code>`).join(', ')} first.</p>` : ''}
      ${task && s.task?.cwd ? `<p class="sn-dim">Runs in <code>${escapeHtml(s.task.cwd)}</code>.</p>` : ''}
      <p class="sn-dim">Kept in <code>${escapeHtml(file)}</code>, which Termilly doesn’t change. <button class="sn-link" data-sw="${ACTION.openFile}">Open it</button></p>
    </div>`;
}

