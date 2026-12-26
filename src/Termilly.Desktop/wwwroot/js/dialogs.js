// @ts-check
// Modal dialogs: new workspace, and a small confirm. Built in the page (no browser dialogs, which would
// block the WebView).

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { newId, emit, EVENTS } from './store.js';
import { closeAll, anyOpen, dropdown } from './popups.js';
import { escapeHtml, badgeHtml } from './ui.js';
import { SETTING_VALUES } from './constants.js';
import { find, field as fieldIn, targetOf, showError } from './dom.js';
import { hereDoc } from './windows.js';

/**
 * Asks the host for a folder (native picker). Resolves to the path, or null when cancelled.
 * @param {string} [initial]
 * @param {string} [window] the window it's over, by its name (a detached window's, js/windows.js); the main one by default
 * @returns {Promise<string | null>}
 */
export function pickFolder(initial, window) {
  return request(PAGE.dialogPickFolder, { initial, window }).then(m => m.path ?? null);
}

/**
 * Asks the host for files (native picker), starting in a folder. Resolves to their paths, none when cancelled.
 * @param {string} [initial]
 * @param {string} [window] as for pickFolder
 * @returns {Promise<string[]>}
 */
export function pickFiles(initial, window) {
  return request(PAGE.dialogPickFiles, { initial, window }).then(m => m.paths ?? []);
}

/**
 * Shows a modal; `build` fills it and returns { submit }, what Enter and the OK button ([data-ok]) do, and `ok` when
 * the button does something Enter mustn't, and `key` for the dialog's own keys (true when it took one; other keys
 * stay in the dialog either way). The Cancel button ([data-cancel]) closes it, as Escape does. Resolves with
 * what close() was given (null when cancelled). A modal that isn't `dismissable` ignores Escape and backdrop clicks
 * (it must be answered); one that is only at times says so each time (New workspace while it clones).
 * @template T
 * @param {string} className
 * @param {string} html
 * @param {(dialog: HTMLElement, close: (result: T | null) => void) => { submit: () => unknown, ok?: () => unknown, key?: (e: KeyboardEvent) => boolean }} build
 * @param {{ dismissable?: boolean | (() => boolean) }} [options]
 * @returns {Promise<T | null>}
 */
export function modal(className, html, build, { dismissable = true } = {}) {
  closeAll();
  const mayDismiss = () => (typeof dismissable === 'function' ? dismissable() : dismissable);
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.innerHTML = `<div class="dialog ${className}" role="dialog" aria-modal="true">${html}</div>`;
  // In the window the user is in: a detached window asks there (js/windows.js).
  const doc = hereDoc();
  doc.body.append(layer);
  const dialog = /** @type {HTMLElement} */ (layer.firstElementChild);

  return new Promise(resolve => {
    /** @param {T | null} result */
    const close = result => {
      layer.remove();
      doc.removeEventListener('keydown', onKey, true);
      resolve(result);
      emit(EVENTS.dialogClosed);
    };
    const { submit, ok = submit, key } = build(dialog, close);
    dialog.querySelector('[data-cancel]')?.addEventListener('click', () => close(null));
    dialog.querySelector('[data-ok]')?.addEventListener('click', () => ok());
    // Selects open the app's own menu (popups.js), which handles its keys while it's open.
    dropdowns(dialog);
    /** @param {KeyboardEvent} e */
    const onKey = e => {
      if (anyOpen()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (mayDismiss()) close(null);
      } else if (e.key === 'Enter' && (e.ctrlKey || !targetOf(e).closest('textarea, [data-no-enter]'))) {
        // Enter submits, except in a text area, where it's a new line and Ctrl+Enter submits.
        e.preventDefault();
        e.stopPropagation();
        submit();
      } else {
        if (key?.(e)) e.preventDefault();
        e.stopPropagation(); // typing in a dialog must not trigger app shortcuts
      }
    };
    doc.addEventListener('keydown', onKey, true);
    layer.addEventListener('mousedown', e => {
      if (e.target === layer && mayDismiss()) close(null);
    });
    /** @type {HTMLElement | null} */ (dialog.querySelector('[autofocus]'))?.focus();
  });
}

/** The app's own menus on a form's selects. @param {HTMLElement} form */
export function dropdowns(form) {
  for (const select of /** @type {NodeListOf<HTMLSelectElement>} */ (form.querySelectorAll(SELECT_FIELD))) dropdown(select);
}

/**
 * Asks to confirm something (a delete, closing a workspace). Resolves true to go ahead. items: what it affects,
 * listed under the question.
 * @param {{ title: string, body: string, confirm?: string, items?: string[] }} question
 * @returns {Promise<boolean>}
 */
export function confirmDialog({ title, body, confirm = OK_LABEL, items = [] }) {
  const list = items.length ? `<ul class="dialog-list">${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '';
  return modal(CONFIRM_DIALOG, `
    <h3>${escapeHtml(title)}</h3>
    <p class="dialog-sub">${escapeHtml(body)}</p>${list}
    <div class="dialog-actions">
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn danger" data-ok autofocus>${escapeHtml(confirm)}</button>
    </div>`, (dialog, close) => {
    return { submit: () => close(true) };
  }).then(result => result === true);
}

/**
 * Asks to confirm, with a choice to tick under the question (off at first): null when cancelled, else whether it was
 * ticked.
 * @param {{ title: string, body: string, confirm?: string, option: string }} question
 * @returns {Promise<boolean | null>}
 */
export function confirmWithOption({ title, body, confirm = OK_LABEL, option }) {
  return modal(CONFIRM_DIALOG, `
    <h3>${escapeHtml(title)}</h3>
    <p class="dialog-sub">${escapeHtml(body)}</p>
    <label class="note-pin dialog-option"><input type="checkbox" data-option> ${escapeHtml(option)}</label>
    <div class="dialog-actions">
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn danger" data-ok autofocus>${escapeHtml(confirm)}</button>
    </div>`, (dialog, close) => ({
    submit: () => close({ ticked: !!(/** @type {HTMLInputElement | null} */ (dialog.querySelector('[data-option]')))?.checked }),
  })).then(result => (result && typeof result === 'object' ? !!result.ticked : null));
}

/**
 * Tells the user something that needs no answer (why an action couldn't run): one OK button.
 * @param {{ title: string, body: string }} notice
 * @returns {Promise<void>}
 */
export function noticeDialog({ title, body }) {
  return modal(CONFIRM_DIALOG, `
    <h3>${escapeHtml(title)}</h3>
    <p class="dialog-sub">${escapeHtml(body)}</p>
    <div class="dialog-actions">
      <button class="btn primary" data-ok autofocus>${OK_LABEL}</button>
    </div>`, (dialog, close) => ({ submit: () => close(true) })).then(() => {});
}

/**
 * Asks which of two ways to go: `keep` (Enter, left out when it's not given) or the `danger` one; null is Cancel (Escape).
 * @param {{ title: string, body: string, keep?: string, danger: string }} question
 * @returns {Promise<string | null>} CHOICE.keep, CHOICE.danger, or null
 */
export function choiceDialog({ title, body, keep, danger }) {
  const dangerButton = `<button class="btn danger" ${keep ? 'data-danger' : 'data-ok autofocus'}>${escapeHtml(danger)}</button>`;
  return modal(CONFIRM_DIALOG, `
    <h3>${escapeHtml(title)}</h3>
    <p class="dialog-sub">${escapeHtml(body)}</p>
    <div class="dialog-actions">
      ${keep ? `${dangerButton}<span class="spacer"></span>` : ''}
      <button class="btn" data-cancel>Cancel</button>
      ${keep ? `<button class="btn primary" data-ok autofocus>${escapeHtml(keep)}</button>` : dangerButton}
    </div>`, (dialog, close) => {
    dialog.querySelector('[data-danger]')?.addEventListener('click', () => close(CHOICE.danger));
    return { submit: () => close(keep ? CHOICE.keep : CHOICE.danger) };
  });
}

/** What choiceDialog answers. */
export const CHOICE = Object.freeze({ keep: 'keep', danger: 'danger' });

/** What the save question answers: save, or drop the changes; null is Cancel (stay). */
export const SAVE_ANSWER = Object.freeze({ save: 'save', discard: 'discard' });

/**
 * Asks what to do with changes that aren't saved: Save (Enter), Don't save, or Cancel (Escape).
 * @param {{ title: string, body: string }} question
 * @returns {Promise<string | null>} SAVE_ANSWER.save, SAVE_ANSWER.discard, or null
 */
export function saveDialog({ title, body }) {
  return modal(CONFIRM_DIALOG, `
    <h3>${escapeHtml(title)}</h3>
    <p class="dialog-sub">${escapeHtml(body)}</p>
    <div class="dialog-actions">
      <button class="btn" data-discard>Don’t save</button>
      <span class="spacer"></span>
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn primary" data-ok autofocus>Save</button>
    </div>`, (dialog, close) => {
    dialog.querySelector('[data-discard]')?.addEventListener('click', () => close(SAVE_ANSWER.discard));
    return { submit: () => close(SAVE_ANSWER.save) };
  });
}

/** The class of the small confirm dialog. */
export const CONFIRM_DIALOG = 'confirm';
/** The class of a dialog that's a form (New workspace, a worktree, a sync code). */
export const FORM_DIALOG = 'new-workspace';
/** The confirm button's label when the question names none. */
const OK_LABEL = 'OK';
/** A button that removes what's ticked, before it says how much (Clear history, Manage themes). */
export const REMOVE_LABEL = 'Remove';
/** The selects a dialog shows as the app's own dropdowns. */
const SELECT_FIELD = 'select.field';
/** Where a dialog says what's wrong with what was entered. */
export const DIALOG_ERROR = '.dialog-error';
/** What the id of a profile made in the editor starts with. */
const CUSTOM_ID_PREFIX = 'custom';
/** The profile editor's fields, by their name attribute. */
const FIELD = Object.freeze({ name: 'name', command: 'command', cwd: 'cwd', env: 'env', tags: 'tags' });

/** The badges a profile of the user's own can have (the first when it names none). */
const PROFILE_ICONS = SETTING_VALUES.profileIcon.all;

/**
 * "NAME=value" lines to an object (blank lines and lines without "=" are skipped).
 * @param {string} text
 */
const parseVariables = text => Object.fromEntries(text.split('\n')
  .map(line => line.trim())
  .filter(line => line && !line.startsWith('#') && line.indexOf('=') > 0)
  .map(line => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim()]));

/** What the profile editor resolves with when the profile is to be deleted. */
export const PROFILE_DELETED = 'delete';

/** The badge a profile gets when it names none (or one the editor doesn't offer). */
const DEFAULT_ICON = PROFILE_ICONS[0];
/** The longest profile name. */
const MAX_PROFILE_NAME = 40;

/**
 * The editor's markup for a profile; `editing` adds Delete and says Save.
 * @param {CustomProfile} p
 * @param {boolean} editing
 */
function profileEditorHtml(p, editing) {
  const variables = Object.entries(p.environment ?? {}).map(([k, v]) => `${k}=${v}`).join('\n');
  return `
    <h3>${editing ? 'Edit profile' : 'New profile'}</h3>
    <p class="dialog-sub">Any command that runs in a terminal: a shell with arguments, ssh, docker exec, kubectl exec…</p>
    <label class="dialog-field">Name
      <input class="field" name="${FIELD.name}" value="${escapeHtml(p.name)}" maxlength="${MAX_PROFILE_NAME}" spellcheck="false" placeholder="e.g. API server" autofocus>
    </label>
    <label class="dialog-field">Command line
      <input class="field mono" name="${FIELD.command}" value="${escapeHtml(p.commandLine)}" spellcheck="false" placeholder="e.g. pwsh.exe -NoLogo -NoExit -Command npm run dev">
    </label>
    <label class="dialog-field">Start folder
      <span class="field-row">
        <input class="field" name="${FIELD.cwd}" value="${escapeHtml(p.workingDirectory ?? '')}" spellcheck="false" placeholder="The workspace’s folder">
        <button class="btn" data-browse data-no-enter>Browse</button>
      </span>
    </label>
    <label class="dialog-field">Environment variables
      <textarea class="field mono" name="${FIELD.env}" rows="3" spellcheck="false" placeholder="NODE_ENV=development&#10;AWS_PROFILE=staging">${escapeHtml(variables)}</textarea>
    </label>
    <label class="dialog-field">Tags
      <input class="field" name="${FIELD.tags}" value="${escapeHtml((p.tags ?? []).join(', '))}" spellcheck="false" placeholder="e.g. prod, ops">
    </label>
    <div class="dialog-field">Badge
      <span class="seg" data-icon-choice>${PROFILE_ICONS.map(icon =>
        `<button data-value="${icon}" data-no-enter aria-label="${icon}" class="${icon === p.icon ? 'on' : ''}">${badgeHtml({ icon })}</button>`).join('')}</span>
    </div>
    <p class="dialog-note">Saved in settings.json without encryption. Keep passwords and tokens out of the variables;
      ssh keys, kubeconfig and cloud logins already work through the commands themselves.</p>
    <p class="dialog-error" hidden></p>
    <div class="dialog-actions">
      ${editing ? '<button class="btn danger-outline" data-delete data-no-enter>Delete</button><span class="spacer"></span>' : ''}
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn primary" data-ok>${editing ? 'Save' : 'Add profile'}</button>
    </div>`;
}

/**
 * Adds or edits one of the user's own profiles. Resolves with the profile to save, PROFILE_DELETED, or null (cancelled).
 * Stored in settings.json, unencrypted, so the dialog says to keep secrets out of the variables.
 * @param {CustomProfile | null} [profile]
 * @returns {Promise<CustomProfile | typeof PROFILE_DELETED | null>}
 */
export function openProfileEditor(profile = null) {
  /** @type {CustomProfile} */
  const p = profile ?? { id: newId(CUSTOM_ID_PREFIX), name: '', commandLine: '', workingDirectory: '', environment: {}, tags: [], icon: DEFAULT_ICON };
  return modal('profile-editor', profileEditorHtml(p, !!profile), (dialog, close) => {
    const field = (/** @type {string} */ name) => fieldIn(dialog, `[name=${name}]`);
    const error = find(dialog, DIALOG_ERROR);
    let icon = PROFILE_ICONS.includes(p.icon) ? p.icon : DEFAULT_ICON;

    find(dialog, '[data-icon-choice]').addEventListener('click', e => {
      const choice = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-value]'));
      if (!choice) return;
      icon = choice.dataset.value ?? DEFAULT_ICON;
      for (const b of dialog.querySelectorAll('[data-icon-choice] [data-value]')) b.classList.toggle('on', b === choice);
    });
    find(dialog, '[data-browse]').addEventListener('click', async () => {
      const path = await pickFolder(field(FIELD.cwd).value);
      if (path) field(FIELD.cwd).value = path;
    });

    const submit = () => {
      const name = field(FIELD.name).value.trim();
      const commandLine = field(FIELD.command).value.trim();
      if (!name || !commandLine) {
        showError(error, !name ? 'Give the profile a name.' : 'Enter the command to run.');
        (!name ? field(FIELD.name) : field(FIELD.command)).focus();
        return;
      }
      close({
        id: p.id,
        name,
        commandLine,
        workingDirectory: field(FIELD.cwd).value.trim() || null,
        environment: parseVariables(field(FIELD.env).value),
        tags: field(FIELD.tags).value.split(',').map(t => t.trim()).filter(Boolean),
        icon,
      });
    };
    dialog.querySelector('[data-delete]')?.addEventListener('click', () => close(PROFILE_DELETED));
    return { submit };
  });
}
