// @ts-check
// New workspace's folder (rules: js/newworkspacerules.js): one on this computer, or a repository cloned for it
// (RepoClone.cs: git signs in by itself, Termilly asks for no password). The dialog also asks where the workspace's
// agents work, this folder or each in a worktree of their own, and for a repository which branch those start from.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { pickFolder } from './dialogs.js';
import { dropdown } from './popups.js';
import { escapeHtml } from './ui.js';
import { field, find, targetOf, showError } from './dom.js';
import { debounce } from './util.js';
import { WORKS_IN, WORKSPACE_WORKS_IN_LABEL } from './worksinrules.js';
import { SOURCE, SOURCE_LABEL, CREATE_LABEL, CLONING, REPO_STATE, NOT_A_REPO_YET, repoName, cloneInto, parentOf, startChoices, worktreeRows } from './newworkspacerules.js';

/**
 * What the dialog knows of the folder: source: SOURCE; workIn: WORKS_IN; repo: REPO_STATE, of the folder or address
 * named; cloning: the folder a clone is going into; parent: where clones go; named: the name the dialog itself gave,
 * which the next address may replace.
 * @typedef {{ source: string, workIn: string, repo: string, cloning: string | null, parent: string, named: string }} SourceForm
 */

/** Where the last clone went: the next one is offered beside it. */
const PARENT_KEY = 'termilly.cloneParent';
/** How long after the last key a folder or an address is looked at, in ms: an address is asked over the network. */
const FOLDER_PAUSE_MS = 250;
const ADDRESS_PAUSE_MS = 600;
/** The mark on "Clone into" once the user typed there: an address no longer changes it. */
const TYPED = 'yes';

/** @returns {SourceForm} */
export const newSourceForm = () => ({ source: SOURCE.folder, workIn: WORKS_IN.folder, repo: REPO_STATE.looking, cloning: null, parent: lastParent(), named: '' });

function lastParent() {
  try { return localStorage.getItem(PARENT_KEY) ?? ''; } catch { return ''; }
}

/** @param {Record<string, string>} labels @param {string} on @param {string} attr */
const segHtml = (labels, on, attr) => `<span class="seg" ${attr}>${Object.entries(labels).map(([value, label]) =>
  `<button${value === on ? ' class="on"' : ''} data-value="${value}" data-no-enter>${escapeHtml(label)}</button>`).join('')}</span>`;

/** The source switch, then the folder's row or the clone's two. */
export const sourceHtml = () => `
    <div class="dialog-field nw-source">${segHtml(SOURCE_LABEL, SOURCE.folder, 'data-source')}</div>
    <label class="dialog-field" data-for="${SOURCE.folder}">Start folder
      <span class="field-row">
        <input class="field" name="cwd" placeholder="Your user folder" spellcheck="false">
        <button class="btn" data-browse data-no-enter>Browse</button>
      </span>
    </label>
    <label class="dialog-field" data-for="${SOURCE.clone}" hidden>Repository
      <input class="field" name="url" placeholder="https://github.com/owner/name.git" spellcheck="false">
    </label>
    <label class="dialog-field" data-for="${SOURCE.clone}" hidden>Clone into
      <span class="field-row">
        <input class="field" name="into" spellcheck="false">
        <button class="btn" data-browse-into data-no-enter>Browse</button>
      </span>
    </label>`;

/** Where the workspace's agents work, for any folder; the branch their worktrees start from, for a repository. */
export const worktreeRowsHtml = () => `
    <div class="dialog-field" data-agents>Agents work in
      <span class="field-row">${segHtml(WORKSPACE_WORKS_IN_LABEL, WORKS_IN.folder, 'data-work-in')}</span>
    </div>
    <p class="nw-no-repo" data-no-repo hidden>${NOT_A_REPO_YET}</p>
    <label class="dialog-field" data-from hidden>Worktrees start from
      <select class="field" name="from" aria-label="Worktrees start from"></select>
    </label>
    <p class="nw-cloning" data-cloning role="status" hidden><span class="busy-spin" aria-hidden="true"></span>${CLONING}</p>
    <p class="dialog-error" data-source-error hidden></p>`;

/**
 * Shows the rows under "Agents work in" for what is known now: the branch choice, or the note of no repository.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
function showRows(dialog, form) {
  const rows = worktreeRows({ source: form.source, worktree: form.workIn === WORKS_IN.worktree, repo: form.repo });
  find(dialog, '[data-from]').hidden = !rows.from;
  find(dialog, '[data-no-repo]').hidden = !rows.notARepo;
}

/**
 * What is known of the folder or address named now, with the branches its worktrees can start from. Undefined: it is
 * still looked at, and what was shown is of the one before, so it is gone until the answer comes.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 * @param {{ current?: string | null, branches: string[] } | null | undefined} repo null: no repository
 */
function showRepo(dialog, form, repo) {
  form.repo = repo === undefined ? REPO_STATE.looking : repo ? REPO_STATE.repo : REPO_STATE.none;
  showRows(dialog, form);
  const select = /** @type {HTMLSelectElement} */ (find(dialog, '[name=from]'));
  select.innerHTML = startChoices({ source: form.source, ...(repo ?? { branches: [] }) }).map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');
  dropdown(select);
}

/**
 * Looks at what the dialog names (the folder, or the address to clone): whether it is a repository, and its branches. An answer that comes after the field changed again is dropped.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
async function look(dialog, form) {
  const cloning = form.source === SOURCE.clone;
  const asked = field(dialog, cloning ? '[name=url]' : '[name=cwd]').value.trim();
  const still = () => dialog.isConnected && form.source === (cloning ? SOURCE.clone : SOURCE.folder) && field(dialog, cloning ? '[name=url]' : '[name=cwd]').value.trim() === asked;
  if (!asked) return showRepo(dialog, form, null);
  if (cloning) {
    const found = await request(PAGE.repoBranches, { url: asked });
    if (still()) showRepo(dialog, form, found.ok ? { current: found.default, branches: found.branches } : null);
    return;
  }
  const found = await request(PAGE.repoFolder, { folder: asked });
  if (still()) showRepo(dialog, form, found.ok && found.isRepo ? { current: found.current, branches: found.branches } : null);
}

/**
 * An address was typed: the clone's folder and the workspace's name follow it, while they are the dialog's own.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
function follow(dialog, form) {
  const url = field(dialog, '[name=url]').value;
  const into = field(dialog, '[name=into]');
  if (!into.dataset.typed) into.value = cloneInto(form.parent, url);
  const name = field(dialog, '[name=name]');
  if (!name.value.trim() || name.value === form.named) {
    form.named = repoName(url);
    name.value = form.named;
  }
}

/**
 * Switches between a folder and a clone: their rows, the button's words, and what the worktree rows are about.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 * @param {string} source
 */
function setSource(dialog, form, source) {
  form.source = source;
  for (const o of dialog.querySelectorAll('[data-source] [data-value]')) o.classList.toggle('on', /** @type {HTMLElement} */ (o).dataset.value === source);
  for (const row of /** @type {NodeListOf<HTMLElement>} */ (dialog.querySelectorAll('[data-for]'))) row.hidden = row.dataset.for !== source;
  find(dialog, '[data-ok]').textContent = CREATE_LABEL[/** @type {keyof typeof CREATE_LABEL} */ (source)];
  find(dialog, '[data-source-error]').hidden = true;
  field(dialog, source === SOURCE.clone ? '[name=url]' : '[name=cwd]').focus();
  look(dialog, form);
}

/**
 * Wires the source switch, both Browse buttons, the fields that are looked at, and the worktree choice.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
export function wireSource(dialog, form) {
  const cwd = field(dialog, '[name=cwd]'), url = field(dialog, '[name=url]'), into = field(dialog, '[name=into]');
  // The folder clones go in the first time: the user's own.
  if (!form.parent) request(PAGE.repoFolder, { folder: '' }).then(m => { if (m.ok && !form.parent) form.parent = m.home; });
  find(dialog, '[data-source]').addEventListener('click', e => {
    const source = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-value]'))?.dataset.value;
    if (source && source !== form.source && !form.cloning) setSource(dialog, form, source);
  });
  find(dialog, '[data-browse]').addEventListener('click', async () => {
    const path = await pickFolder(cwd.value);
    if (!path) return;
    cwd.value = path;
    showRepo(dialog, form, undefined);
    look(dialog, form);
  });
  find(dialog, '[data-browse-into]').addEventListener('click', async () => {
    const path = await pickFolder(parentOf(into.value) || form.parent);
    if (!path) return;
    // The folder picked is the one clones go in: the repository's own folder is made inside it.
    form.parent = path;
    delete into.dataset.typed;
    follow(dialog, form);
  });
  // What was shown is of the folder or address before: gone until the new one answers, so it can't be created with.
  const lookAtFolder = debounce(() => look(dialog, form), FOLDER_PAUSE_MS);
  cwd.addEventListener('input', () => {
    showRepo(dialog, form, undefined);
    lookAtFolder();
  });
  const lookAtAddress = debounce(() => look(dialog, form), ADDRESS_PAUSE_MS);
  url.addEventListener('input', () => {
    showRepo(dialog, form, undefined);
    follow(dialog, form);
    lookAtAddress();
  });
  into.addEventListener('input', () => { into.dataset.typed = TYPED; });
  find(dialog, '[data-work-in]').addEventListener('click', e => {
    const place = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-value]'))?.dataset.value;
    if (!place) return;
    form.workIn = place;
    for (const o of dialog.querySelectorAll('[data-work-in] [data-value]')) o.classList.toggle('on', /** @type {HTMLElement} */ (o).dataset.value === place);
    showRows(dialog, form);
  });
  // The folder the dialog starts on (none: the user's own) is looked at too, so worktrees picked for it say what happens.
  look(dialog, form);
}

/**
 * Shows that a clone runs: the note, the button's words, and nothing to change meanwhile.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 * @param {string | null} into the folder it goes into; null once it ended
 */
function showCloning(dialog, form, into) {
  form.cloning = into;
  find(dialog, '[data-cloning]').hidden = !into;
  const ok = /** @type {HTMLButtonElement} */ (find(dialog, '[data-ok]'));
  ok.disabled = !!into;
  ok.textContent = into ? CLONING : CREATE_LABEL[SOURCE.clone];
  for (const name of ['url', 'into']) field(dialog, `[name=${name}]`).disabled = !!into;
}

/**
 * The workspace's folder: the one typed, or the one the repository was cloned into just now. Null when a clone was
 * needed and didn't happen: the dialog says why, and stays.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 * @returns {Promise<string | null>}
 */
export async function folderOf(dialog, form) {
  if (form.source !== SOURCE.clone) return field(dialog, '[name=cwd]').value;
  const error = find(dialog, '[data-source-error]');
  const url = field(dialog, '[name=url]'), into = field(dialog, '[name=into]');
  error.hidden = true;
  if (!url.value.trim()) return url.focus(), null;
  if (!into.value.trim()) return into.focus(), null;
  showCloning(dialog, form, into.value.trim());
  const cloned = await request(PAGE.repoClone, { url: url.value.trim(), into: into.value.trim() });
  if (!dialog.isConnected) return null; // cancelled meanwhile: stopClone ended it
  showCloning(dialog, form, null);
  if (!cloned.ok) return showError(error, `It could not be cloned: ${cloned.message}`), null;
  try { localStorage.setItem(PARENT_KEY, parentOf(cloned.path)); } catch { /* a convenience only */ }
  return cloned.path;
}

/**
 * Ends the clone the dialog started, when it was closed over one.
 * @param {SourceForm} form
 */
export function stopClone(form) {
  if (form.cloning) send(PAGE.repoCloneStop, { into: form.cloning });
}

/**
 * What the dialog says of the workspace's agents: where they work, and the branch their worktrees start from (none:
 * the one checked out). A folder that is no repository keeps the choice: its agents get worktrees once it is one.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
export function worktreeChoice(dialog, form) {
  if (form.workIn !== WORKS_IN.worktree) return {};
  const from = find(dialog, '[data-from]').hidden ? null : /** @type {HTMLSelectElement} */ (find(dialog, '[name=from]')).value || null;
  return { agentsWorkIn: WORKS_IN.worktree, worktreesFrom: from };
}
