// @ts-check
// Settings › Appearance › Layout › Gaps between panels: off, the sidebar, terminals and tools beside them meet on a
// line with square corners, as in Minimal. The body's data attribute carries it to the stylesheets.

import { state, on, EVENTS } from './store.js';
import { refreshDockedPanels } from './dom.js';
import { scheduleFit } from './terminals.js';
import { panelsOf } from './panelrules.js';

function apply() {
  const now = panelsOf(state.settings.interface);
  const body = document.body;
  body.classList.toggle('full-pane-outline', !!now && state.settings.interface.fullPaneOutline);
  if (body.dataset.panels === now) return;
  if (now) body.dataset.panels = now;
  else delete body.dataset.panels;
  // The terminals' room changes with the gaps, and the docked tools' with the gap beside them.
  refreshDockedPanels();
  scheduleFit();
}

apply();
on(EVENTS.settings, apply);
