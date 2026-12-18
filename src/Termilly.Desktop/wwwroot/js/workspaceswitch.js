// @ts-check
// How going to another workspace moves (Settings › Appearance › Layout › Workspaces): off, or one of a few ways. The
// root element's data-workspace-switch carries it to css/panes.css; js/panes.js asks whether it's animated at all.

import { state, on, EVENTS } from './store.js';
import { SETTING_VALUES } from './constants.js';

/** The root element's attribute, and its value while switching isn't animated. */
const SWITCH_ATTRIBUTE = 'workspaceSwitch';
const NOT_ANIMATED = 'off';

/** Whether the workspace left stays in sight while the new one comes in. */
export const animatesSwitch = () => state.settings.interface.workspaceAnimation !== false;

function apply() {
  document.documentElement.dataset[SWITCH_ATTRIBUTE] = animatesSwitch()
    ? state.settings.interface.workspaceTransition ?? SETTING_VALUES.workspaceTransition.default : NOT_ANIMATED;
}

apply();
on(EVENTS.settings, apply);
