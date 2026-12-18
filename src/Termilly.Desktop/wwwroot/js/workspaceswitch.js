// @ts-check
// Whether going to another workspace is animated (Settings › Appearance › Layout › Workspaces). The root element's
// data-workspace-switch tells css/panes.css when it isn't; js/panes.js asks too.

import { state, on, EVENTS } from './store.js';

/** The root element's attribute, there only while switching isn't animated. */
const SWITCH_ATTRIBUTE = 'workspaceSwitch';
const NOT_ANIMATED = 'off';

/** Whether the workspace left stays in sight, fading, while the new one comes in. */
export const animatesSwitch = () => state.settings.interface.workspaceAnimation !== false;

function apply() {
  const { dataset } = document.documentElement;
  if (animatesSwitch()) delete dataset[SWITCH_ATTRIBUTE];
  else dataset[SWITCH_ATTRIBUTE] = NOT_ANIMATED;
}

apply();
on(EVENTS.settings, apply);
