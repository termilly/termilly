// @ts-check
// A group of the user's own in the sidebar, made or changed: its name, what agents do with it in the user's own words,
// whether they add to it on their own, and whether the user edits it by hand. The buttons under the words only add a line to them.

import { modal, FORM_DIALOG, DIALOG_ERROR } from './dialogs.js';
import { escapeHtml } from './ui.js';
import { ownGroups, ownGroup, addOwnGroup, changeOwnGroup } from './owngroups.js';
import { LIMIT, nameError, editedByHand } from './owngrouprules.js';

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
/** Whether the user adds and changes items by hand. */
const HAND = Object.freeze({ on: 'on', off: 'off' });
const ON = 'on';
/** A line that starts with its number. */
const NUMBERED = /^\s*\d+[.)]\s/;

/** The words with a part's line at their end, numbered after those there. @param {string} tell @param {string} line */
export function withPart(tell, line) {
  const words = tell.trimEnd();
  const n = words.split('\n').filter(l => NUMBERED.test(l)).length + 1;
  return `${words}${words ? '\n' : ''}${n}. ${line}`;
}

/** One of the dialog’s choices. @param {string} kind @param {string} value @param {string} label @param {boolean} on */
const choiceHtml = (kind, value, label, on) => `<button type="button" data-${kind}="${value}" data-no-enter class="${on ? ON : ''}" aria-pressed="${on}">${label}</button>`;

/** Marks a choice as the one picked of its row. @param {HTMLElement} picked */
function pick(picked) {
  for (const each of picked.parentElement?.children ?? []) {
    each.classList.toggle(ON, each === picked);
    each.setAttribute('aria-pressed', String(each === picked));
  }
}

/** @param {{ name: string, tell: string, asks: boolean, byHand: boolean }} set @param {boolean} editing */
function dialogHtml({ name, tell, asks, byHand }, editing) {
  return `<h3>${editing ? 'Edit group' : 'New group'}</h3>
    <label class="dialog-field">Name
      <input class="field" name="name" maxlength="${LIMIT.name}" value="${escapeHtml(name)}" spellcheck="false" autofocus>
    </label>
    <label class="dialog-field">What agents do
      <textarea class="field" name="tell" rows="7" maxlength="${LIMIT.tell}" placeholder="In your own words">${escapeHtml(tell)}</textarea>
    </label>
    <div class="own-parts">${PARTS.map((part, i) => `<button type="button" class="btn small" data-part="${i}" data-no-enter>${part.label}</button>`).join('')}</div>
    <div class="dialog-field">When
      <span class="seg own-when">${choiceHtml('when', WHEN.own, 'On their own', !asks)}${choiceHtml('when', WHEN.asked, 'Only when I ask', asks)}</span>
    </div>
    <div class="dialog-field">Edit by hand
      <span class="seg own-when">${choiceHtml('hand', HAND.on, 'On', byHand)}${choiceHtml('hand', HAND.off, 'Off', !byHand)}</span>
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
  let byHand = !group || editedByHand(group);
  return modal(FORM_DIALOG, dialogHtml({ ...(group ?? { name: '', tell: '', asks: false }), byHand }, !!group), (dialog, close) => {
    const name = /** @type {HTMLInputElement} */ (dialog.querySelector('[name="name"]'));
    const tell = /** @type {HTMLTextAreaElement} */ (dialog.querySelector('[name="tell"]'));
    const error = /** @type {HTMLElement} */ (dialog.querySelector(DIALOG_ERROR));
    let asks = group?.asks ?? false;
    dialog.addEventListener('click', e => {
      const button = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest('[data-part], [data-when], [data-hand]'));
      if (button?.dataset.part) {
        tell.value = withPart(tell.value, PARTS[Number(button.dataset.part)].line);
        tell.focus();
      } else if (button) {
        if (button.dataset.when) asks = button.dataset.when === WHEN.asked;
        else byHand = button.dataset.hand === HAND.on;
        pick(button);
      }
    });
    return {
      submit: () => {
        const wrong = nameError(ownGroups().filter(g => g.id !== id), name.value);
        error.textContent = wrong;
        error.hidden = !wrong;
        if (wrong) return name.focus();
        const set = { name: name.value.trim(), tell: tell.value.trim(), asks, byHand };
        if (id) changeOwnGroup(id, set);
        else addOwnGroup(set);
        close(true);
      },
    };
  });
}
