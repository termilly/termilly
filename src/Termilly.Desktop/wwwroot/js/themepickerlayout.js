// @ts-check
// The Quick bar Appearance picker's Layout tab (js/themepicker.js): the app's zoom, how strong the app's, terminals' and
// agents' text is, and the panels' gaps, outline and animations, one line each as the Background tab. A change shows at once.

import { state } from './store.js';
import { setSetting } from './preferences.js';
import { escapeHtml } from './ui.js';
import { zoomStepsHtml, zoomOf } from './zoomrules.js';
import { syncZoomSteps } from './zoomsteps.js';
import { brightnessSliderHtml, brightnessInput, syncBrightness } from './brightnessslider.js';
import { syncBound, greyByNeeds, boundClick } from './settings/bound.js';
import { toggle } from './settings/controls.js';
import { SECTION } from './settings/page.js';
import { find } from './dom.js';

/** The fonts whose brightness is set here, by the setting that holds it. */
const BRIGHTNESS_ROWS = Object.freeze([
  { label: 'App', key: 'interface.textBrightness' },
  { label: 'Terminals', key: 'terminal.textBrightness' },
  { label: 'Agents', key: 'agents.textBrightness' },
]);

/** @param {{ label: string, control: string, needs?: string, description?: string }} o */
const optionHtml = o => `<div class="thp-opt"${o.needs ? ` data-needs="${o.needs}"` : ''}${o.description ? ` title="${escapeHtml(o.description)}"` : ''}>
  <span class="thp-opt-name">${o.label}</span><span class="thp-opt-ctl">${o.control}</span></div>`;

const HTML = `<div class="thp-bg">
  <h4 class="thp-group">Size</h4>
  ${optionHtml({ label: 'Zoom', description: 'The whole app: text, icons and terminals.', control: `<div class="size-control font-size-steps zoom-steps">${zoomStepsHtml(zoomOf(state.settings))}</div>` })}
  <h4 class="thp-group">Text brightness</h4>
  ${BRIGHTNESS_ROWS.map(r => optionHtml({ label: r.label, control: brightnessSliderHtml(r.key, `${r.label} text brightness`) })).join('')}
  <h4 class="thp-group">Panels</h4>
  ${optionHtml({ label: 'Distance between panels', description: 'Space and rounded corners around the sidebar, terminals and panels.', control: toggle('interface.panelGaps') })}
  ${optionHtml({ label: 'Full outline', description: 'Mark the selected pane on all sides instead of just the left.', control: toggle('interface.fullPaneOutline'), needs: '!interface.panelGaps' })}
  ${optionHtml({ label: 'Panel animations', description: 'Terminals slide into their new size when one closes or opens, or a panel docks.', control: toggle('interface.layoutAnimation') })}
</div>`;

/** Its rows, once the picker is on the page (mount). */
const tab = { rows: /** @type {HTMLElement | null} */ (null) };

/** Each control at its setting, and the rows that don't apply greyed out. */
function sync() {
  if (!tab.rows) return;
  syncZoomSteps(tab.rows);
  syncBound(tab.rows);
  greyByNeeds(tab.rows);
  syncBrightness(tab.rows);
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
  click: target => boundClick(target, setSetting),
  input(target) { brightnessInput(target, setSetting); },
  settingsChanged: sync,
};
