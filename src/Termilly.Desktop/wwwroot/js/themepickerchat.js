// @ts-check
// The Quick bar Appearance picker's Chat style tab (js/themepicker.js): how the Chat view is drawn, for all terminals,
// with Settings' own pictures (js/settings/agentstyles.js). There only while the terminal in use runs an agent with a
// Chat view. A change shows at once.

import { setSetting } from './preferences.js';
import { focusedTab } from './panes.js';
import { hasCompact } from './compact.js';
import { pickedView } from './agentview.js';
import { syncBound, boundClick } from './settings/bound.js';
import { styleChoice, stepGroupsChoice, STEP_GROUPS_PICK, CODE_PICKS, codeChoice } from './settings/agentstyles.js';
import { SECTION } from './settings/page.js';
import { SETTING_VALUES } from './constants.js';
import { find } from './dom.js';

/** Its rows and the line for a terminal in the Native view, once the picker is on the page (mount). */
const tab = { rows: /** @type {HTMLElement | null} */ (null), native: /** @type {HTMLElement | null} */ (null) };

/** Whether a terminal has the tab. @param {Tab | null | undefined} terminal */
export const chatTabFor = terminal => !!terminal && hasCompact(terminal);

function sync() {
  if (!tab.rows || !tab.native) return;
  syncBound(tab.rows);
  const terminal = focusedTab();
  tab.native.hidden = !terminal || pickedView(terminal) !== SETTING_VALUES.agentView.full;
}

/** @type {import('./themepickertab.js').PickerTab} */
export const CHAT_TAB = {
  id: 'chat',
  label: 'Chat style',
  section: SECTION.appearanceAgents,
  html: `<div class="thp-bg thp-chat"><p class="thp-native" hidden>This terminal is in the Native view. Styles show in Chat.</p>
  <div class="thp-opt" title="${STEP_GROUPS_PICK.description}"><span class="thp-opt-name">${STEP_GROUPS_PICK.label}</span><span class="thp-opt-ctl">${stepGroupsChoice()}</span></div>
  ${CODE_PICKS.map(pick => `<div class="thp-opt" title="${pick.description}"><span class="thp-opt-name">${pick.label}</span><span class="thp-opt-ctl">${codeChoice(pick)}</span></div>`).join('')}
  ${styleChoice()}</div>`,
  foot: '',
  available: () => chatTabFor(focusedTab()),
  mount(pane) {
    tab.rows = find(pane, '.thp-chat');
    tab.native = find(pane, '.thp-native');
  },
  opened() {},
  shown: sync,
  click: target => boundClick(target, setSetting),
  settingsChanged: sync,
};
