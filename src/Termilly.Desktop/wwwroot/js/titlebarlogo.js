// @ts-check
// The title bar logo's colours (Settings › Appearance › Layout): as it's drawn, or two of the theme's, a trial until one
// is picked. The root element's data attribute carries them to css/titlebar.css; detached windows take the page's root
// attributes along.

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';

/** The root's data attribute (data-logo-colors) css/titlebar.css reads. */
const COLORS_ATTRIBUTE = 'logoColors';

function apply() {
  document.documentElement.dataset[COLORS_ATTRIBUTE] = state.settings.interface.logoColors ?? SETTING_VALUES.logoColors.default;
}

apply();
on(EVENTS.settings, apply);
