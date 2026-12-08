// @ts-check
// The theme picker's Theme tab (js/themepicker.js): the themes in a list, each with its small window. A click puts a
// theme on at once, and so do Up and Down; Enter keeps it and closes the picker; Back to puts
// back the theme the picker opened on.

import { getSetting, GROUPS } from './store.js';
import { galleryThemes, importedThemes, themeById, themeId, THEME_SETTING } from './themes.js';
import { THEME_FILTER, THEME_FILTER_LABEL, SEARCH_LABEL, shownThemes, themeNote, stepTheme } from './themelist.js';
import { themeWindowHtml } from './themepreview.js';
import { updateSettings } from './preferences.js';
import { escapeHtml } from './ui.js';
import { HINT_CHECK } from './popups.js';
import { SECTION } from './settings/page.js';
import { SETTING_VALUES } from './constants.js';
import { find } from './dom.js';

const SYSTEM_NAME = 'System';
const ROW = '[data-theme-id]';
const BACK = '.thp-back';
const FILTER = '[data-thp-filter]';
/** The keys that step through the list, and which way. */
const KEY_STEP = /** @type {Readonly<Record<string, number>>} */ (Object.freeze({ ArrowUp: -1, ArrowDown: 1 }));

const SETTLE_KEY = 'Enter';
/** A key on its own: not with Ctrl, Alt, Shift or the like, nor an input method's. @param {KeyboardEvent} e */
const isPlain = e => !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

/** Its parts, once the picker is on the page (mount), the filter, and the theme setting the picker opened on. */
const tab = {
  list: /** @type {HTMLElement | null} */ (null),
  search: /** @type {HTMLInputElement | null} */ (null),
  back: /** @type {HTMLElement | null} */ (null),
  filter: /** @type {string} */ (THEME_FILTER.all),
  opened: '',
  /** The imported themes the list was made with: the same list until one is imported or removed (themes.js). */
  imports: importedThemes(),
};

/** @param {import('./themes.js').Theme} t */
const rowHtml = t => `<button class="thp-row" role="option" data-theme-id="${escapeHtml(t.id)}" title="${escapeHtml(t.name)}">${themeWindowHtml(t.preview)}
  <span class="thp-name"><b>${escapeHtml(t.name)}</b><span>${escapeHtml(themeNote(t))}</span></span>${HINT_CHECK}</button>`;

/** @param {string} setting a theme's id, or System */
const settingName = setting => (setting === SETTING_VALUES.theme.system ? SYSTEM_NAME : themeById(setting)?.name ?? setting);

/** The list as the filter and the search say. */
function fill() {
  if (!tab.list || !tab.search) return;
  tab.imports = importedThemes();
  const shown = shownThemes(galleryThemes(), tab.filter, tab.search.value);
  tab.list.innerHTML = shown.length ? shown.map(rowHtml).join('') : '<p class="thp-none">No themes match.</p>';
  mark();
}

/** The theme on screen marked, the filter's choice, and Back to while the theme differs from the one it opened on. */
function mark() {
  if (!tab.list || !tab.back) return;
  const on = themeId();
  for (const row of /** @type {NodeListOf<HTMLElement>} */ (tab.list.querySelectorAll(ROW))) {
    row.classList.toggle('on', row.dataset.themeId === on);
    row.setAttribute('aria-selected', String(row.dataset.themeId === on));
  }
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (/** @type {HTMLElement} */ (tab.list.parentElement).querySelectorAll(FILTER))) {
    b.classList.toggle('on', b.dataset.thpFilter === tab.filter);
  }
  tab.back.hidden = getSetting(THEME_SETTING) === tab.opened;
  tab.back.textContent = `Back to ${settingName(tab.opened)}`;
}

/** @type {import('./themepickertab.js').PickerTab} */
export const THEMES_TAB = {
  id: 'theme',
  label: 'Theme',
  section: SECTION.appearance,
  html: `<div class="thp-tools"><input class="field thp-search" type="search" placeholder="${SEARCH_LABEL}" spellcheck="false" autocomplete="off" aria-label="${SEARCH_LABEL}">
      <span class="seg thp-filter">${Object.values(THEME_FILTER).map(f => `<button data-thp-filter="${f}">${THEME_FILTER_LABEL[f]}</button>`).join('')}</span></div>
    <div class="thp-list" role="listbox" aria-label="Themes"></div>`,
  foot: '<button class="btn thp-back" hidden></button>',
  mount(pane) {
    tab.list = find(pane, '[role=listbox]');
    tab.search = /** @type {HTMLInputElement} */ (find(pane, '.thp-search'));
    tab.back = find(pane, BACK);
    tab.search.addEventListener('input', fill);
  },
  opened() { tab.opened = getSetting(THEME_SETTING); },
  // The theme on gets the keyboard, so Up and Down try the next ones straight away.
  shown() {
    fill();
    // With the theme on filtered out, the first row takes it, so the keys still reach the list.
    const on = /** @type {HTMLElement | null} */ (tab.list?.querySelector('.thp-row.on') ?? tab.list?.querySelector(ROW) ?? null);
    on?.scrollIntoView({ block: 'center' });
    on?.focus({ preventScroll: true });
  },
  key(e) {
    const step = KEY_STEP[e.key];
    if (!step || !tab.list || !isPlain(e)) return false;
    const rows = /** @type {HTMLElement[]} */ ([...tab.list.querySelectorAll(ROW)]);
    const next = stepTheme(rows.map(r => /** @type {string} */ (r.dataset.themeId)), themeId(), step);
    const row = rows.find(r => r.dataset.themeId === next);
    if (!row) return false;
    if (next !== themeId()) updateSettings(GROUPS.interface, { theme: next });
    row.scrollIntoView({ block: 'nearest' });
    // In the search box the keyboard stays, to go on typing.
    if (document.activeElement !== tab.search) row.focus({ preventScroll: true });
    return true;
  },
  // On a theme (the buttons around the list keep their own Enter), or in the search box while the theme on is listed.
  enter(e) {
    if (e.key !== SETTLE_KEY || !isPlain(e)) return false;
    const target = /** @type {Element} */ (e.target);
    const row = /** @type {HTMLElement | null} */ (target.closest(ROW));
    if (!row) return target === tab.search && !!tab.list?.querySelector('.thp-row.on');
    // The theme on is left as it is: System stays System, not the theme it shows as.
    if (row.dataset.themeId !== themeId()) updateSettings(GROUPS.interface, { theme: row.dataset.themeId });
    return true;
  },
  click(target) {
    const row = /** @type {HTMLElement | null} */ (target.closest(ROW));
    const filter = /** @type {HTMLElement | null} */ (target.closest(FILTER));
    if (row) updateSettings(GROUPS.interface, { theme: row.dataset.themeId });
    else if (filter) {
      tab.filter = /** @type {string} */ (filter.dataset.thpFilter);
      fill();
    } else if (target.closest(BACK)) updateSettings(GROUPS.interface, { theme: tab.opened });
    else return false;
    return true;
  },
  // The theme changed here or elsewhere (Settings, the palette): the marks follow; a theme imported or removed in
  // Settings: the list is made again.
  settingsChanged() {
    if (importedThemes() !== tab.imports) fill();
    else mark();
  },
};
