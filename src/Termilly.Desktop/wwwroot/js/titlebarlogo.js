// @ts-check
// The title bar logo's theme colours and how much of its square the letters fill (Settings › Appearance › Layout), a
// trial until one of each is picked. The root element's data attributes carry them to css/titlebar.css; detached
// windows take the page's root attributes along.

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';

/** The root's data attributes (data-logo-colors, data-logo-letters) css/titlebar.css reads. */
const COLORS_ATTRIBUTE = 'logoColors';
const LETTERS_ATTRIBUTE = 'logoLetters';

function apply() {
  const look = state.settings.interface;
  document.documentElement.dataset[COLORS_ATTRIBUTE] = look.logoColors ?? SETTING_VALUES.logoColors.default;
  document.documentElement.dataset[LETTERS_ATTRIBUTE] = look.logoLetters ?? SETTING_VALUES.logoLetters.default;
}

apply();
on(EVENTS.settings, apply);
