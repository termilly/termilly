// @ts-check
// Settings › Appearance › Layout › Gaps between panels: off, the sidebar, terminals and tools beside them meet on a
// line with square corners, as in Minimal. And Page colour: what is behind a page with no terminals on it. The body's data attributes carry them to the stylesheets.

import { state, on, EVENTS } from './store.js';
import { refreshDockedPanels } from './dom.js';
import { scheduleFit } from './terminals.js';
import { panelsOf, pageColorOf } from './panelrules.js';

function apply() {
  const now = panelsOf(state.settings.interface);
  const body = document.body;
  body.classList.toggle('full-pane-outline', !!now && state.settings.interface.fullPaneOutline);
  const page = pageColorOf(state.settings.interface);
  if (page) body.dataset.pageColor = page;
  else delete body.dataset.pageColor;
  if (body.dataset.panels === now) return;
  if (now) body.dataset.panels = now;
  else delete body.dataset.panels;
  // The terminals' room changes with the gaps, and the docked tools' with the gap beside them.
  refreshDockedPanels();
  scheduleFit();
}

apply();
on(EVENTS.settings, apply);
