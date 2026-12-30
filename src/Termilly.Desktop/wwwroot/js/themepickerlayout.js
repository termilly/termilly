// @ts-check
// The Quick bar Appearance picker's Layout tab (js/themepicker.js): the app's zoom, how strong and how heavy the app's,
// terminals' and agents' text is, the title bar hidden or not, and the panels' gaps and outline, one line each as the Background tab. A change shows at once.

import { state } from './store.js';
import { setSetting } from './preferences.js';
import { escapeHtml } from './ui.js';
import { zoomStepsHtml, zoomOf } from './zoomrules.js';
import { syncZoomSteps } from './zoomsteps.js';
import { brightnessSlider, weightSlider } from './textsliders.js';
import { syncBound, greyByNeeds, boundClick } from './settings/bound.js';
import { toggle, seg } from './settings/controls.js';
import { TOOLBAR_STYLE_PICK, TOOLBAR_FORM_PICK, WORKSPACE_LOGO_PICK, workspaceLogoChoice, PAGE_COLOR_PICK, FOCUS_WIDTH_PICK, FOCUS_SIDES_PICK, PINNED_PROMPTS_PICK } from './settings/appearancepictures.js';
import { SECTION } from './settings/page.js';
import { find } from './dom.js';

/** The fonts whose text is set here, by the settings group that holds it. */
const FONT_ROWS = Object.freeze([
  { label: 'App', group: 'interface' },
  { label: 'Terminals', group: 'terminal' },
  { label: 'Agents', group: 'agents' },
]);

/** @param {{ label: string, control: string, needs?: string, description?: string }} o */
const optionHtml = o => `<div class="thp-opt"${o.needs ? ` data-needs="${o.needs}"` : ''}${o.description ? ` title="${escapeHtml(o.description)}"` : ''}>
  <span class="thp-opt-name">${o.label}</span><span class="thp-opt-ctl">${o.control}</span></div>`;

const HTML = `<div class="thp-bg">
  <h4 class="thp-group">Size</h4>
  ${optionHtml({ label: 'Zoom', description: 'The whole app: text, icons and terminals.', control: `<div class="size-control font-size-steps zoom-steps">${zoomStepsHtml(zoomOf(state.settings))}</div>` })}
  <h4 class="thp-group">Text brightness</h4>
  ${FONT_ROWS.map(r => optionHtml({ label: r.label, control: brightnessSlider.html(`${r.group}.textBrightness`, `${r.label} text brightness`) })).join('')}
  <h4 class="thp-group">Text weight</h4>
  ${FONT_ROWS.map(r => optionHtml({ label: r.label, control: weightSlider.html(`${r.group}.textWeight`, `${r.label} text weight`) })).join('')}
  <h4 class="thp-group">Title bar</h4>
  ${optionHtml({ label: 'Hide the title bar', description: 'Search, the toolbar and the window buttons show when the mouse is at the top edge.', control: toggle('interface.hideTitleBar') })}
  ${optionHtml({ label: TOOLBAR_STYLE_PICK.label, description: TOOLBAR_STYLE_PICK.description, control: seg(TOOLBAR_STYLE_PICK.key, TOOLBAR_STYLE_PICK.options), needs: TOOLBAR_STYLE_PICK.needs })}
  ${optionHtml({ label: TOOLBAR_FORM_PICK.label, description: TOOLBAR_FORM_PICK.description, control: seg(TOOLBAR_FORM_PICK.key, TOOLBAR_FORM_PICK.options), needs: TOOLBAR_FORM_PICK.needs })}
  ${optionHtml({ label: WORKSPACE_LOGO_PICK.label, description: WORKSPACE_LOGO_PICK.description, control: workspaceLogoChoice(), needs: WORKSPACE_LOGO_PICK.needs })}
  ${optionHtml({ label: FOCUS_WIDTH_PICK.label, description: FOCUS_WIDTH_PICK.description, control: seg(FOCUS_WIDTH_PICK.key, FOCUS_WIDTH_PICK.options) })}
  ${optionHtml({ label: FOCUS_SIDES_PICK.label, description: FOCUS_SIDES_PICK.description, control: seg(FOCUS_SIDES_PICK.key, FOCUS_SIDES_PICK.options) })}
  ${optionHtml({ label: PINNED_PROMPTS_PICK.label, description: PINNED_PROMPTS_PICK.description, control: seg(PINNED_PROMPTS_PICK.key, PINNED_PROMPTS_PICK.options) })}
  <h4 class="thp-group">Panels</h4>
  ${optionHtml({ label: 'Distance between panels', description: 'Space and rounded corners around the sidebar, terminals and panels.', control: toggle('interface.panelGaps') })}
  ${optionHtml({ label: 'Full outline', description: 'Mark the selected pane on all sides instead of just the left.', control: toggle('interface.fullPaneOutline'), needs: '!interface.panelGaps' })}
  ${optionHtml({ label: PAGE_COLOR_PICK.label, description: PAGE_COLOR_PICK.description, control: seg(PAGE_COLOR_PICK.key, PAGE_COLOR_PICK.options), needs: PAGE_COLOR_PICK.needs })}</div>`;

/** Its rows, once the picker is on the page (mount). */
const tab = { rows: /** @type {HTMLElement | null} */ (null) };

/** Each control at its setting, and the rows that don't apply greyed out. */
function sync() {
  if (!tab.rows) return;
  syncZoomSteps(tab.rows);
  syncBound(tab.rows);
  greyByNeeds(tab.rows);
  brightnessSlider.sync(tab.rows);
  weightSlider.sync(tab.rows);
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
  input(target) {
    if (!brightnessSlider.input(target, setSetting)) weightSlider.input(target, setSetting);
  },
  settingsChanged: sync,
};
