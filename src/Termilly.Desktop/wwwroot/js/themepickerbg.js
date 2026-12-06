// @ts-check
// The theme picker's Background tab (js/themepicker.js): Settings › Background's options (settings/appearancebackground.js),
// one line each with what each does in its tooltip (research/mockups/theme-picker B). A change shows at once; Undo
// changes puts back the background the picker opened on.

import { state, GROUPS } from './store.js';
import { setSetting, updateSettings } from './preferences.js';
import { escapeHtml } from './ui.js';
import { backgroundChanged } from './themelist.js';
import { backgroundGroups, pictureClick, syncSeeThrough } from './settings/appearancebackground.js';
import { syncBound, greyByNeeds, boundClick, boundInput } from './settings/bound.js';
import { SECTION } from './settings/page.js';
import { find } from './dom.js';

const UNDO = '.thp-undo';

/** Its parts, once the picker is on the page (mount), the background settings it opened on, and the options as drawn. */
const tab = {
  rows: /** @type {HTMLElement | null} */ (null),
  undo: /** @type {HTMLElement | null} */ (null),
  /** @type {Record<string, unknown>} */
  opened: {},
  drawn: '',
};

/** @param {import('./settings/appearancebackground.js').BackgroundOption} o */
const optionHtml = o => `<div class="thp-opt"${o.needs ? ` data-needs="${o.needs}"` : ''}${o.description ? ` title="${escapeHtml(o.description)}"` : ''}>
  <span class="thp-opt-name">${o.label}</span><span class="thp-opt-ctl">${o.control}</span></div>`;

/** The options as the settings make them now (the picture row shows the picture, a colour choice the colour set). */
const optionsHtml = () => backgroundGroups().map(g => `<h4 class="thp-group">${g.heading}</h4>${g.options.map(optionHtml).join('')}`).join('');

/** The options drawn again, then shown as the settings are. */
function fill() {
  if (!tab.rows) return;
  tab.drawn = optionsHtml();
  tab.rows.innerHTML = tab.drawn;
  sync();
}

/** Each control at its setting, rows that don't apply greyed out, and Undo changes while anything changed. */
function sync() {
  if (!tab.rows || !tab.undo) return;
  syncBound(tab.rows);
  greyByNeeds(tab.rows);
  syncSeeThrough(tab.rows);
  tab.undo.hidden = !backgroundChanged(tab.opened, state.settings.background);
}

/** @type {import('./themepickertab.js').PickerTab} */
export const BACKGROUND_TAB = {
  id: 'background',
  label: 'Background',
  section: SECTION.appearanceBackground,
  html: '<div class="thp-bg"></div>',
  foot: '<button class="btn thp-undo" hidden>Undo changes</button>',
  mount(pane) {
    tab.rows = find(pane, '.thp-bg');
    tab.undo = find(pane, UNDO);
  },
  opened() { tab.opened = { ...state.settings.background }; },
  shown: fill,
  click(target) {
    if (!tab.rows) return false;
    if (target.closest(UNDO)) {
      updateSettings(GROUPS.background, tab.opened);
      return true;
    }
    return pictureClick(target, tab.rows, fill) || boundClick(target, setSetting);
  },
  input: target => boundInput(target, setSetting),
  // Changed here or elsewhere: drawn again only when the options look different (a picture, a colour choice), so a
  // slider being dragged stays in hand.
  settingsChanged() {
    if (optionsHtml() !== tab.drawn) fill();
    else sync();
  },
};
