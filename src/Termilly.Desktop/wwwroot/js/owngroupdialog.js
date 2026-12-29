// @ts-check
// A group of the user's own in the sidebar, made or changed: its name, what agents do with it in the user's own words,
// and whether they add to it on their own. The buttons under the words only add a line to them.

import { modal, FORM_DIALOG, DIALOG_ERROR } from './dialogs.js';
import { escapeHtml } from './ui.js';
import { ownGroups, ownGroup, addOwnGroup, changeOwnGroup } from './owngroups.js';
import { LIMIT, nameError } from './owngrouprules.js';

/** What an item can hold: the button, and the line it adds. */
const PARTS = Object.freeze([
  { label: 'Title', line: 'title - short summary, 2 sentences max' },
  { label: 'Text', line: 'text - what I should know before I open it' },
  { label: 'Web page', line: 'url - shortened link to the page' },
  { label: 'File', line: 'file - path to the file' },
  { label: 'Folder', line: 'folder - path to the folder' },
  { label: 'Notepad page', line: 'notepad - the page you wrote' },
  { label: 'Terminal', line: 'terminal - the one you worked in' },
]);
/** When agents add to it. */
const WHEN = Object.freeze({ own: 'own', asked: 'asked' });
const ON = 'on';
/** A line that starts with its number. */
const NUMBERED = /^\s*\d+[.)]\s/;

/** The words with a part's line at their end, numbered after those there. @param {string} tell @param {string} line */
export function withPart(tell, line) {
  const words = tell.trimEnd();
  const n = words.split('\n').filter(l => NUMBERED.test(l)).length + 1;
  return `${words}${words ? '\n' : ''}${n}. ${line}`;
}

/** @param {{ name: string, tell: string, asks: boolean }} set @param {boolean} editing */
function dialogHtml({ name, tell, asks }, editing) {
  const when = (/** @type {string} */ value, /** @type {string} */ label, /** @type {boolean} */ on) => `<button type="button" data-when="${value}" data-no-enter class="${on ? ON : ''}" aria-pressed="${on}">${label}</button>`;
  return `<h3>${editing ? 'Edit group' : 'New group'}</h3>
    <label class="dialog-field">Name
      <input class="field" name="name" maxlength="${LIMIT.name}" value="${escapeHtml(name)}" spellcheck="false" autofocus>
    </label>
    <label class="dialog-field">What agents do
      <textarea class="field" name="tell" rows="7" maxlength="${LIMIT.tell}" placeholder="In your own words">${escapeHtml(tell)}</textarea>
    </label>
    <div class="own-parts">${PARTS.map((part, i) => `<button type="button" class="btn small" data-part="${i}" data-no-enter>${part.label}</button>`).join('')}</div>
    <div class="dialog-field">When
      <span class="seg own-when">${when(WHEN.own, 'On their own', !asks)}${when(WHEN.asked, 'Only when I ask', asks)}</span>
    </div>
    <p class="dialog-note">Agents read this as they start.</p>
    <p class="dialog-error" hidden></p>
    <div class="dialog-actions"><button class="btn" data-cancel data-no-enter>Cancel</button><button class="btn primary" data-ok>${editing ? 'Save' : 'Add group'}</button></div>`;
}

/**
 * Makes a group, or changes one. Resolves true once it's saved.
 * @param {string | null} id the group to change; null for a new one
 */
export function editOwnGroup(id) {
  const group = ownGroup(id);
  return modal(FORM_DIALOG, dialogHtml(group ?? { name: '', tell: '', asks: false }, !!group), (dialog, close) => {
    const name = /** @type {HTMLInputElement} */ (dialog.querySelector('[name="name"]'));
    const tell = /** @type {HTMLTextAreaElement} */ (dialog.querySelector('[name="tell"]'));
    const error = /** @type {HTMLElement} */ (dialog.querySelector(DIALOG_ERROR));
    let asks = group?.asks ?? false;
    dialog.addEventListener('click', e => {
      const button = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest('[data-part], [data-when]'));
      if (button?.dataset.part) {
        tell.value = withPart(tell.value, PARTS[Number(button.dataset.part)].line);
        tell.focus();
      } else if (button) {
        asks = button.dataset.when === WHEN.asked;
        for (const each of dialog.querySelectorAll('[data-when]')) {
          each.classList.toggle(ON, each === button);
          each.setAttribute('aria-pressed', String(each === button));
        }
      }
    });
    return {
      submit: () => {
        const wrong = nameError(ownGroups().filter(g => g.id !== id), name.value);
        error.textContent = wrong;
        error.hidden = !wrong;
        if (wrong) return name.focus();
        const set = { name: name.value.trim(), tell: tell.value.trim(), asks };
        if (id) changeOwnGroup(id, set);
        else addOwnGroup(set);
        close(true);
      },
    };
  });
}
