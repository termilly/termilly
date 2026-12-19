// @ts-check
// The Quick bar Appearance picker's Layout tab (js/themepicker.js): the app's zoom, how strong the app's, terminals' and
// agents' text is, and the panels' gaps and outline, one line each as the Background tab. A change shows at once.

import { getSetting, state } from './store.js';
import { setSetting } from './preferences.js';
import { escapeHtml } from './ui.js';
import { zoomStepsHtml, zoomOf, MINUS_ICON, PLUS_ICON } from './zoomrules.js';
import { syncZoomSteps } from './zoomsteps.js';
import { allowedBrightness, brightnessText, BRIGHTNESS_TITLES } from './textbrightness.js';
import { syncBound, greyByNeeds, boundClick } from './settings/bound.js';
import { toggle } from './settings/controls.js';
import { SECTION } from './settings/page.js';
import { find } from './dom.js';

/** A brightness line's buttons: the setting they step, and which way. */
const STEP_BUTTON = '[data-bright-key][data-bright-by]';
const STEP_VALUE = '[data-bright-value]';
const LESS = -1;
const MORE = 1;

/** The fonts whose brightness is set here, by the setting that holds it. */
const BRIGHTNESS_ROWS = Object.freeze([
  { label: 'App', key: 'interface.textBrightness' },
  { label: 'Terminals', key: 'terminal.textBrightness' },
  { label: 'Agents', key: 'agents.textBrightness' },
]);

/** @param {{ label: string, control: string, needs?: string, description?: string }} o */
const optionHtml = o => `<div class="thp-opt"${o.needs ? ` data-needs="${o.needs}"` : ''}${o.description ? ` title="${escapeHtml(o.description)}"` : ''}>
  <span class="thp-opt-name">${o.label}</span><span class="thp-opt-ctl">${o.control}</span></div>`;

/** @param {string} key */
const brightnessSteps = key => `<div class="size-control font-size-steps">
  <button data-bright-key="${key}" data-bright-by="${LESS}" title="${BRIGHTNESS_TITLES.smaller}">${MINUS_ICON}</button>
  <span class="font-step-value" data-bright-value="${key}"></span>
  <button data-bright-key="${key}" data-bright-by="${MORE}" title="${BRIGHTNESS_TITLES.larger}">${PLUS_ICON}</button></div>`;

const HTML = `<div class="thp-bg">
  <h4 class="thp-group">Size</h4>
  ${optionHtml({ label: 'Zoom', description: 'The whole app: text, icons and terminals.', control: `<div class="size-control font-size-steps zoom-steps">${zoomStepsHtml(zoomOf(state.settings))}</div>` })}
  <h4 class="thp-group">Text brightness</h4>
  ${BRIGHTNESS_ROWS.map(r => optionHtml({ label: r.label, control: brightnessSteps(r.key) })).join('')}
  <h4 class="thp-group">Panels</h4>
  ${optionHtml({ label: 'Gaps', description: 'Space and rounded corners around the sidebar, terminals and panels.', control: toggle('interface.panelGaps') })}
  ${optionHtml({ label: 'Full outline', description: 'Mark the selected pane on all sides instead of just the left.', control: toggle('interface.fullPaneOutline'), needs: '!interface.panelGaps' })}
</div>`;

/** Its rows, once the picker is on the page (mount). */
const tab = { rows: /** @type {HTMLElement | null} */ (null) };

/** Each control at its setting, and the rows that don't apply greyed out. */
function sync() {
  if (!tab.rows) return;
  syncZoomSteps(tab.rows);
  syncBound(tab.rows);
  greyByNeeds(tab.rows);
  for (const value of /** @type {NodeListOf<HTMLElement>} */ (tab.rows.querySelectorAll(STEP_VALUE))) {
    value.textContent = brightnessText(getSetting(/** @type {string} */ (value.dataset.brightValue)) ?? 0);
  }
}

/** @type {import('./themepickertab.js').PickerTab} */
export const LAYOUT_TAB = {
  id: 'layout',
  label: 'Layout',
  section: SECTION.appearanceLayout,
  html: HTML,
  foot: '',
  mount(pane) { tab.rows = find(pane, '.thp-bg'); },
  opened() {},
  shown: sync,
  // Zoom's buttons work wherever they are (js/zoomsteps.js), so a click on them is left to that.
  click(target) {
    const step = /** @type {HTMLElement | null} */ (target.closest(STEP_BUTTON));
    if (!step) return boundClick(target, setSetting);
    const key = /** @type {string} */ (step.dataset.brightKey);
    setSetting(key, allowedBrightness((getSetting(key) ?? 0) + Number(step.dataset.brightBy)));
    return true;
  },
  settingsChanged: sync,
};
