// @ts-check
// The Quick bar's theme picker (research/mockups/theme-picker A): the themes in a list by the button, each with its
// small window. A click puts a theme on at once and the list stays open, so one after another can be tried and seen
// on the whole window; a click elsewhere leaves it be, and only its close button closes it. Back to puts back the
// theme it opened on.

import { getSetting, on, emit, EVENTS, GROUPS } from './store.js';
import { galleryThemes, importedThemes, themeById, themeId, THEME_SETTING } from './themes.js';
import { THEME_FILTER, THEME_FILTER_LABEL, SEARCH_LABEL, shownThemes, themeNote } from './themelist.js';
import { themeWindowHtml } from './themepreview.js';
import { updateSettings } from './preferences.js';
import { escapeHtml, ICONS } from './ui.js';
import { HINT_CHECK, SIDE } from './popups.js';
import { WINDOW_EDGE } from './menutab.js';
import { SECTION } from './settings/page.js';
import { SETTING_VALUES } from './constants.js';
import { find, targetOf } from './dom.js';

/** How far the picker sits from its button. */
const GAP = 6;
const SYSTEM_NAME = 'System';
const ROW = '[data-theme-id]';
const BACK = '.thp-back';

document.body.insertAdjacentHTML('beforeend', `<div class="theme-picker" role="dialog" aria-label="Theme" hidden><div class="thp-head"><span class="thp-title">Theme</span><span class="thp-now"></span>
    <button class="pane-btn thp-close" title="Close" aria-label="Close">${ICONS.close}</button></div>
  <div class="thp-tools"><input class="field thp-search" type="search" placeholder="${SEARCH_LABEL}" spellcheck="false" autocomplete="off" aria-label="${SEARCH_LABEL}">
    <span class="seg thp-filter">${Object.values(THEME_FILTER).map(f => `<button data-thp-filter="${f}">${THEME_FILTER_LABEL[f]}</button>`).join('')}</span></div>
  <div class="thp-list" role="listbox" aria-label="Themes"></div>
  <div class="thp-foot"><button class="btn thp-back" hidden></button><button class="thp-more">More in Settings</button></div></div>`);
const panel = /** @type {HTMLElement} */ (document.body.lastElementChild);
const list = find(panel, '[role=listbox]');
const search = /** @type {HTMLInputElement} */ (find(panel, '.thp-search'));
const back = find(panel, BACK);

/**
 * What the picker shows (a THEME_FILTER), the theme setting it opened on (Back to puts it back), and its button with
 * the side it opens on (popups.js SIDE).
 * @type {{ filter: string, opened: string, anchor: HTMLElement | null, side: string }}
 */
const view = { filter: THEME_FILTER.all, opened: '', anchor: null, side: SIDE.above };

/** @param {import('./themes.js').Theme} t */
const rowHtml = t => `<button class="thp-row" role="option" data-theme-id="${escapeHtml(t.id)}" title="${escapeHtml(t.name)}">${themeWindowHtml(t.preview)}
  <span class="thp-name"><b>${escapeHtml(t.name)}</b><span>${escapeHtml(themeNote(t))}</span></span>${HINT_CHECK}</button>`;

/** The imported themes the list was made with: the same list until one is imported or removed (themes.js). */
let listedImports = importedThemes();

/** The list as the filter and the search say. */
function fill() {
  listedImports = importedThemes();
  const shown = shownThemes(galleryThemes(), view.filter, search.value);
  list.innerHTML = shown.length ? shown.map(rowHtml).join('') : '<p class="thp-none">No themes match.</p>';
  mark();
}

/** @param {string} setting a theme's id, or System */
const settingName = setting => (setting === SETTING_VALUES.theme.system ? SYSTEM_NAME : themeById(setting)?.name ?? setting);

/** The theme on screen marked, its name at the top, the filter's choice, and Back to while it differs from the start. */
function mark() {
  const on = themeId();
  for (const row of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll(ROW))) {
    row.classList.toggle('on', row.dataset.themeId === on);
    row.setAttribute('aria-selected', String(row.dataset.themeId === on));
  }
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (panel.querySelectorAll('[data-thp-filter]'))) b.classList.toggle('on', b.dataset.thpFilter === view.filter);
  find(panel, '.thp-now').textContent = settingName(getSetting(THEME_SETTING));
  back.hidden = getSetting(THEME_SETTING) === view.opened;
  back.textContent = `Back to ${settingName(view.opened)}`;
}

/** Against its button: above it in the sidebar's row, beside it in the rail, under it in Minimal's strip. */
function place() {
  if (!view.anchor?.isConnected) return;
  const at = view.anchor.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = panel;
  const fit = (/** @type {number} */ v, /** @type {number} */ size, /** @type {number} */ room) => Math.max(WINDOW_EDGE, Math.min(v, room - size - WINDOW_EDGE));
  const left = view.side === SIDE.right ? at.right + GAP : at.left;
  const top = view.side === SIDE.below ? at.bottom + GAP : view.side === SIDE.right ? at.bottom - h : at.top - GAP - h;
  panel.style.left = `${fit(left, w, innerWidth)}px`;
  panel.style.top = `${fit(top, h, innerHeight)}px`;
}

/**
 * Opens the picker by its Quick bar button, on the theme on now; open already, it stays as it is.
 * @param {HTMLElement} button
 * @param {string} side where it goes from the button (popups.js SIDE)
 */
export function openThemePicker(button, side) {
  view.anchor = button;
  view.side = side;
  if (!panel.hidden) return place();
  view.opened = getSetting(THEME_SETTING);
  panel.hidden = false;
  fill();
  place();
  list.querySelector('.thp-row.on')?.scrollIntoView({ block: 'center' });
}

export const closeThemePicker = () => { panel.hidden = true; };

panel.addEventListener('click', e => {
  const target = targetOf(e);
  const row = /** @type {HTMLElement | null} */ (target.closest(ROW));
  const filter = /** @type {HTMLElement | null} */ (target.closest('[data-thp-filter]'));
  if (row) updateSettings(GROUPS.interface, { theme: row.dataset.themeId });
  else if (filter) {
    view.filter = /** @type {string} */ (filter.dataset.thpFilter);
    fill();
  } else if (target.closest(BACK)) updateSettings(GROUPS.interface, { theme: view.opened });
  else if (target.closest('.thp-more')) emit(EVENTS.openSettings, SECTION.appearance);
  else if (target.closest('.thp-close')) closeThemePicker();
});
search.addEventListener('input', fill);
// The theme changed here or elsewhere (Settings, the palette): the marks follow; a theme imported or removed in
// Settings: the list is made again.
on(EVENTS.settings, () => {
  if (panel.hidden) return;
  if (importedThemes() !== listedImports) fill();
  else mark();
});
addEventListener('resize', () => { if (!panel.hidden) place(); });
