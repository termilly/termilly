// @ts-check
// The popovers of Implement's window (js/implementwindow.js) that are more than a list of choices: its presets, and what the
// agent gets with the user's own words.

import { showMenu, openPopover, closePopover, SEPARATOR } from './popups.js';
import { escapeHtml, ICONS } from './ui.js';
import { field, find } from './dom.js';
import { PRESET, PRESET_NAMES, PRESET_NAME_MOST } from './implementsetup.js';

/** @typedef {import('./implementwords.js').Draft} Draft */
/** @typedef {import('./implementsetup.js').Preset} Preset */

/** Naming a preset is a form: Enter saves it. */
const FORM = 'form';
/** The window's popovers show over its dialog. */
export const MENU_CLASS = 'im-menu';
const SAVE_NEW = 'Save as a new preset';

/** What the user can do with presets. @typedef {{ pick: (id: string) => void, saveList: () => void, saveOver: (preset: Preset) => void, saveNew: (name: string) => void, remove: (preset: Preset) => void }} PresetActions */

/**
 * The presets: Termilly's and the user's, and saving the setup shown.
 * @param {HTMLElement} anchor
 * @param {{ picked: string, changed: boolean, mine: readonly Preset[] }} now
 * @param {PresetActions} does
 */
export function openPresets(anchor, { picked, changed, mine }, does) {
  const own = mine.find(preset => preset.id === picked);
  const save = !changed ? [] : own ? [{ label: `Save changes to ${own.name}`, action: () => does.saveOver(own) }]
    : picked === PRESET.list ? [{ label: 'Save as this list’s plan', action: does.saveList }] : [];
  const menu = showMenu([
    ...Object.entries(PRESET_NAMES).map(([id, label]) => ({ label, picked: id === picked, action: () => does.pick(id) })),
    ...mine.map(preset => ({ label: preset.name, picked: preset.id === picked, action: () => does.pick(preset.id) })),
    SEPARATOR, ...save, { label: SAVE_NEW, action: () => nameIt(anchor, does.saveNew) },
  ], anchor, { className: MENU_CLASS });
  addDeletes(menu, mine, does.remove);
}

/**
 * Each preset of the user's has a button beside it that deletes it.
 * @param {HTMLElement} menu
 * @param {readonly Preset[]} mine
 * @param {(preset: Preset) => void} remove
 */
function addDeletes(menu, mine, remove) {
  const rows = [...menu.querySelectorAll('.menu-row')].slice(Object.keys(PRESET_NAMES).length);
  mine.forEach((preset, i) => {
    const row = rows[i];
    if (!row) return;
    const line = row.ownerDocument.createElement('div');
    line.className = 'im-preset';
    row.replaceWith(line);
    const button = row.ownerDocument.createElement('button');
    Object.assign(button, { type: 'button', className: 'im-icon', title: 'Delete this preset', innerHTML: ICONS.trash });
    button.setAttribute('aria-label', `Delete ${preset.name}`);
    button.addEventListener('click', e => {
      e.stopPropagation();
      closePopover(menu);
      remove(preset);
    });
    line.append(row, button);
  });
}

/** Asks what a new preset is called. @param {HTMLElement} anchor @param {(name: string) => void} save */
function nameIt(anchor, save) {
  const pop = document.createElement(FORM);
  pop.className = `popover ${MENU_CLASS} im-naming`;
  pop.innerHTML = `<input class="field" placeholder="Preset name" aria-label="Preset name" maxlength="${PRESET_NAME_MOST}" autocomplete="off" spellcheck="false"><button class="btn primary">Save</button>`;
  pop.addEventListener('submit', e => {
    e.preventDefault();
    const name = field(pop, 'input').value.trim();
    if (!name) return;
    closePopover(pop);
    save(name);
  });
  openPopover(pop, anchor, { dynamic: true });
  field(pop, 'input').focus();
}

/**
 * What the agent gets of the task or issue, and what the user adds.
 * @param {HTMLElement} anchor
 * @param {Draft} draft
 * @param {() => void} changed
 */
export function openNotes(anchor, draft, changed) {
  const { source, gets } = draft;
  const pop = document.createElement('section');
  pop.className = `popover ${MENU_CLASS} im-notes`;
  const check = (/** @type {string} */ key, /** @type {string} */ label, /** @type {boolean} */ on, /** @type {boolean} */ fixed) =>
    `<label class="im-check"><input type="checkbox" data-gets="${key}"${on ? ' checked' : ''}${fixed ? ' disabled' : ''}>${escapeHtml(label)}</label>`;
  pop.innerHTML = `<span class="im-cap">The agent gets</span>${check('', source.text, true, true)}${source.gets.map(([key, label]) => check(key, label, gets.has(key), false)).join('')}
    <label class="im-cap">Additional instructions<textarea class="field" placeholder="Files to avoid, acceptance criteria, tests to run…">${escapeHtml(draft.note)}</textarea></label>`;
  pop.addEventListener('change', e => {
    const box = /** @type {HTMLInputElement} */ (e.target);
    const key = box.dataset.gets;
    if (!key) return;
    if (box.checked) gets.add(key);
    else gets.delete(key);
  });
  const text = /** @type {HTMLTextAreaElement} */ (find(pop, 'textarea'));
  text.addEventListener('input', () => { draft.note = text.value.trim(); });
  openPopover(pop, anchor, { dynamic: true, onClose: changed });
  text.focus();
}
