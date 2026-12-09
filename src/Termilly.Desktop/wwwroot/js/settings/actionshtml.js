// @ts-check
// Settings › Actions' markup (js/settings/actions.js): the actions in a list, and the picked one's form beside it. Pure: the
// actions in, HTML out.

import { escapeHtml } from '../ui.js';
import { chordHtml } from '../keymap.js';
import { ACTION_PLACEHOLDER } from '../constants.js';

/** What opens in the browser, with no arguments. */
const WEB_TARGET = /^\s*(https?:\/\/|\{repo\})/i;
/** @param {string} target */
export const isWeb = target => WEB_TARGET.test(target);

/** When an action with one of these variables shows, said on its button. @type {Record<string, string>} */
const SHOWS_ONLY = { [ACTION_PLACEHOLDER.url]: 'The action shows only on links', [ACTION_PLACEHOLDER.image]: 'The action shows only on images' };

/** @param {ActionSetting} a */
export const isOn = a => a.enabled !== false;

/** The keys button's content. @param {ActionSetting} a */
export const keysLabel = a => (a.shortcut ? chordHtml(a.shortcut) : 'Add keys');

/**
 * An action in the list: its name and keys, or that it's off, and a dot while it has changes not saved.
 * @param {ActionSetting} a
 * @param {boolean} picked
 * @param {boolean} unsaved
 */
const itemHtml = (a, picked, unsaved) => `<button class="act-item${isOn(a) ? '' : ' off'}${unsaved ? ' unsaved' : ''}" role="option" data-act-pick="${escapeHtml(a.id)}"
  aria-selected="${picked}" tabindex="${picked ? 0 : -1}"><span class="act-name">${escapeHtml(a.name)}</span><i class="act-dot" title="Not saved"></i>${
  isOn(a) ? `<span class="act-chord">${a.shortcut ? chordHtml(a.shortcut) : ''}</span>` : '<span class="act-off">Off</span>'}</button>`;

/** The variables an address or arguments can use (Actions.cs fills them in). */
const VARIABLES = `<div class="act-vars">${ACTION_PLACEHOLDER.all.map(v =>
  `<button data-act-var="{${v}}"${SHOWS_ONLY[v] ? ` title="${SHOWS_ONLY[v]}"` : ''}>{${v}}</button>`).join('')}</div>`;

/**
 * A switch with its label.
 * @param {string} control its data attribute
 * @param {string} label
 * @param {boolean} on
 * @param {string} title
 */
const switchHtml = (control, label, on, title = '') => `<label for="${control}"${title ? ` title="${title}"` : ''}>${label}</label>
  <button class="switch" role="switch" id="${control}" data-${control} aria-checked="${on}"><span></span></button>`;

/**
 * The picked action's form. Cancel and Save show only while it has changes.
 * @param {ActionSetting} a
 * @param {boolean} unsaved
 */
const formHtml = (a, unsaved) => `<div class="act-form" data-act="${escapeHtml(a.id)}">
    <label for="act-name">Name</label><input class="field" id="act-name" data-act-field="name" value="${escapeHtml(a.name)}" spellcheck="false">
    <label for="act-target">Opens</label><input class="field mono" id="act-target" data-act-field="target" value="${escapeHtml(a.target)}" placeholder="https:// or a program" spellcheck="false">
    <div class="act-args" data-act-args${isWeb(a.target) ? ' hidden' : ''}><label for="act-arguments">Arguments</label><input class="field mono" id="act-arguments" data-act-field="arguments" value="${escapeHtml(a.arguments ?? '')}" spellcheck="false"></div>
    ${VARIABLES}
    <label for="act-keys">Keys</label><button class="act-set-keys soft-keys" id="act-keys" data-act-keys title="The keys that run it while Termilly has focus. Backspace, or Ctrl+click, removes them.">${keysLabel(a)}</button>
    ${switchHtml('act-menu', 'Context menu', !!a.menu, 'On a terminal’s right-click menu, when what it needs is there')}
    ${switchHtml('act-enabled', 'On', isOn(a))}
    <div class="act-foot"><button class="act-remove" data-act-delete>Remove</button><span class="act-waiting" data-act-waiting${unsaved ? '' : ' hidden'}>
      <button class="btn small" data-act-cancel>Cancel</button><button class="btn small primary" data-act-save>Save</button></span></div>
  </div>`;

/**
 * The page: the list, and the picked action beside it (under it when there's no room).
 * @param {ActionSetting[]} list
 * @param {ActionSetting | undefined} picked
 * @param {(id: string) => boolean} unsaved
 */
export const actionsHtml = (list, picked, unsaved) => (picked
  ? `<div class="act-page"><div class="act-split"><div class="act-list soft-keys" role="listbox" aria-label="Actions">${
    list.map(a => itemHtml(a, a === picked, unsaved(a.id))).join('')}</div>${formHtml(picked, unsaved(picked.id))}</div></div>`
  : '<p class="set-desc set-empty">No actions yet.</p>');
