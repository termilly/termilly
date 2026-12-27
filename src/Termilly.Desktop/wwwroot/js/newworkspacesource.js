// @ts-check
// New workspace's folder (rules: js/newworkspacerules.js): one on this computer, or a repository cloned for it
// (RepoClone.cs: git signs in by itself, Termilly asks for no password). The dialog also asks where the workspace's
// agents work, this folder or each in a worktree of their own, and for a repository which branch those start from.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { pickFolder } from './dialogs.js';
import { dropdown } from './popups.js';
import { escapeHtml } from './ui.js';
import { field, find, targetOf } from './dom.js';
import { debounce } from './util.js';
import { WORKS_IN, WORKSPACE_WORKS_IN_LABEL } from './worksinrules.js';
import { USER_FOLDER, SOURCE, SOURCE_LABEL, CREATE_LABEL, REPO_STATE, NOT_A_REPO_YET, DEPTH_LABEL, DEFAULT_DEPTH, MAX_DEPTH, repoName, startChoices, worktreeRows } from './newworkspacerules.js';
import { cloneTarget, lastParent, lastDepth } from './newworkspaceclone.js';

/** @typedef {import('./newworkspacerules.js').SourceForm} SourceForm */

/** How long after the last key a folder or an address is looked at, in ms: an address is asked over the network. */
const FOLDER_PAUSE_MS = 250;
const ADDRESS_PAUSE_MS = 600;
/** The switch for where agents work. */
const WORK_IN_ATTR = 'data-work-in';
/** The mark on "Clone into"'s line when the folder the clone makes is there already. */
const TAKEN = 'taken';

/** @returns {SourceForm} */
export const newSourceForm = () => ({ source: SOURCE.folder, workIn: WORKS_IN.folder, repo: REPO_STATE.looking, cloning: null, background: false, taken: false, parent: lastParent(), named: '' });

/** @param {Record<string, string>} labels @param {string} on @param {string} attr */
export const segHtml = (labels, on, attr) => `<span class="seg" ${attr}>${Object.entries(labels).map(([value, label]) =>
  `<button${value === on ? ' class="on"' : ''} data-value="${value}" data-no-enter>${escapeHtml(label)}</button>`).join('')}</span>`;

/**
 * A click on one of a switch's choices marks it and says which it is.
 * @param {HTMLElement} root
 * @param {string} attr the switch's
 * @param {(value: string) => void} picked
 */
export function wireSeg(root, attr, picked) {
  const seg = find(root, `[${attr}]`);
  seg.addEventListener('click', e => {
    const option = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-value]'));
    if (!option) return;
    for (const o of seg.querySelectorAll('[data-value]')) o.classList.toggle('on', o === option);
    picked(/** @type {string} */ (option.dataset.value));
  });
}

/** The source switch, then the folder's row or the clone's. @param {string} [label] the switch's own (the page names each row) */
export const sourceHtml = (label = '') => `
    <div class="dialog-field nw-source">${label}${segHtml(SOURCE_LABEL, SOURCE.folder, 'data-source')}</div>
    <label class="dialog-field" data-for="${SOURCE.folder}">Start folder
      <span class="field-row">
        <input class="field" name="cwd" placeholder="${USER_FOLDER}" spellcheck="false">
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
      <span class="nw-into" data-into-hint></span>
    </label>
    <div class="dialog-field" data-for="${SOURCE.clone}" hidden>Depth
      <span class="field-row nw-depth">
        <button type="button" class="switch" role="switch" aria-checked="false" data-depth-on data-no-enter aria-label="${DEPTH_LABEL}"><span></span></button>
        <span class="nw-depth-text">${DEPTH_LABEL}<small>Faster for big repositories</small></span>
        <input class="field nw-depth-count" name="depth" type="number" min="1" max="${MAX_DEPTH}" step="1" value="${lastDepth() ?? DEFAULT_DEPTH}" aria-label="Commits" hidden>
      </span>
    </div>`;

/** Where the workspace's agents work, for any folder; the branch their worktrees start from, for a repository. */
export const worktreeRowsHtml = () => `
    <div class="dialog-field" data-agents>Agents work in
      <span class="field-row">${segHtml(WORKSPACE_WORKS_IN_LABEL, WORKS_IN.folder, WORK_IN_ATTR)}</span>
    </div>
    <p class="nw-no-repo" data-no-repo hidden>${NOT_A_REPO_YET}</p>
    <label class="dialog-field" data-from hidden>Worktrees start from
      <select class="field" name="from" aria-label="Worktrees start from"></select>
    </label>`;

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
 * An address was typed: the workspace's name follows it, while it is the dialog's own.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
function follow(dialog, form) {
  const url = field(dialog, '[name=url]').value;
  const name = field(dialog, '[name=name]');
  if (!name.value.trim() || name.value === form.named) {
    form.named = repoName(url);
    name.value = form.named;
  }
}

/**
 * The folder the clone makes, under "Clone into": the repository's name in the folder named. It must not be there
 * with files in it; git makes it.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
async function showTarget(dialog, form) {
  const hint = find(dialog, '[data-into-hint]');
  const target = cloneTarget(dialog);
  form.taken = false;
  hint.classList.remove(TAKEN);
  hint.innerHTML = target ? `Makes <b>${escapeHtml(target)}</b>` : '';
  if (!target) return;
  const found = await request(PAGE.repoFolder, { folder: target });
  if (!dialog.isConnected || cloneTarget(dialog) !== target || !found.ok || !found.taken) return;
  form.taken = true;
  hint.classList.add(TAKEN);
  hint.textContent = `${target} is there already.`;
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
  const into = field(dialog, '[name=into]');
  if (source === SOURCE.clone && !into.value) into.value = form.parent;
  field(dialog, source === SOURCE.clone ? '[name=url]' : '[name=cwd]').focus();
  look(dialog, form);
}

/**
 * The depth switch: the number of commits shows while it is on.
 * @param {HTMLElement} dialog
 */
function wireDepth(dialog) {
  const on = find(dialog, '[data-depth-on]');
  on.addEventListener('click', () => {
    const now = on.getAttribute('aria-checked') !== String(true);
    on.setAttribute('aria-checked', String(now));
    const count = field(dialog, '[name=depth]');
    count.hidden = !now;
    if (now) count.focus();
  });
}

/**
 * "Clone into" and its Browse: the folder the clone makes is shown as either changes. Gives what looks at it again,
 * for a new address.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
function wireInto(dialog, form) {
  const into = field(dialog, '[name=into]');
  const lookAtTarget = debounce(() => showTarget(dialog, form), FOLDER_PAUSE_MS);
  find(dialog, '[data-browse-into]').addEventListener('click', async () => {
    // The folder picked is the one the repository's own folder is made in.
    const path = await pickFolder(into.value || form.parent);
    if (!path) return;
    into.value = path;
    showTarget(dialog, form);
  });
  into.addEventListener('input', lookAtTarget);
  return lookAtTarget;
}

/**
 * Wires the source switch, both Browse buttons, the fields that are looked at, and the worktree choice.
 * @param {HTMLElement} dialog
 * @param {SourceForm} form
 */
export function wireSource(dialog, form) {
  const cwd = field(dialog, '[name=cwd]'), url = field(dialog, '[name=url]'), into = field(dialog, '[name=into]');
  // The folder clones go in the first time: the user's own.
  if (!form.parent) request(PAGE.repoFolder, { folder: '' }).then(m => {
    if (!m.ok || form.parent) return;
    form.parent = m.home;
    if (!into.value) into.value = m.home;
  });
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
  const lookAtTarget = wireInto(dialog, form);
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
    lookAtTarget();
  });
  wireDepth(dialog);
  wireSeg(dialog, WORK_IN_ATTR, place => {
    form.workIn = place;
    showRows(dialog, form);
  });
  // The folder the dialog starts on (none: the user's own) is looked at too, so worktrees picked for it say what happens.
  look(dialog, form);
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
