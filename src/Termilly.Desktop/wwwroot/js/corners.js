// @ts-check
// How round the app's corners are (Settings › Appearance › Layout). The stylesheets draw every corner as its size times
// --corners (css/base.css); it's set on the root element, whose attributes detached windows copy (windows.js).

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';

const CORNERS = '--corners';
/** The setting's percent that draws corners as they are. */
const AS_DRAWN = 100;

function apply() {
  const percent = state.settings.interface.cornerRadius ?? SETTING_VALUES.cornerRadius.default;
  document.documentElement.style.setProperty(CORNERS, String(percent / AS_DRAWN));
}

apply();
on(EVENTS.settings, apply);
