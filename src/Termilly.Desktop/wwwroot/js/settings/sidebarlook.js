// @ts-check
// The settings that change how the sidebar looks, with their names and choices, once: Settings › Layout and › Agents
// show them in their rows, and the Workspaces bar's panel (js/sidebarlookpanel.js) shows them all together.

import { toggle, seg, choices, OFF_LABEL } from './controls.js';
import { pictureChoice } from './appearancepictures.js';
import { SETTING_VALUES } from '../constants.js';

const { costDisplay, sidebarMark, workspaceMark, sidebarPulls, recentlyClosedRows } = SETTING_VALUES;

/** The Agent activity line's setting: on or off as words (agentLine), so the panel's switch is its own. */
export const AGENT_LINE_SETTING = 'agents.line';

/** The on/off settings, by name: [setting, name]. */
export const LOOK_SWITCH = Object.freeze({
  slider: ['interface.workspaceSlider', 'One workspace at a time'],
  dots: ['interface.workspaceDots', 'Colour dots'],
  names: ['interface.workspaceNameColors', 'Colour names'],
  lines: ['interface.treeLines', 'Tree lines'],
  animation: ['interface.workspaceAnimation', 'Workspace switching'],
  windowsUnder: ['interface.windowsUnderTerminals', 'Windows also under terminals'],
  windowPlace: ['interface.windowPlaceInline', 'Windows: workspace on the same line'],
  draft: ['interface.draftMark', 'Pen for unsent prompts'],
});

/** The Agent activity line's name. */
export const AGENT_LINE_LABEL = 'Agent activity line';

/** A switch for one of LOOK_SWITCH. @param {keyof typeof LOOK_SWITCH} which */
export const lookToggle = which => toggle(LOOK_SWITCH[which][0]);

/** The pick-one settings: their names and controls. */
export const LOOK_PICK = Object.freeze({
  sidebarMark: { label: 'Highlight', control: () => pictureChoice('interface.sidebarMark',
    [[sidebarMark.terminal, 'Terminal'], [sidebarMark.row, 'Full row'], [sidebarMark.block, 'Block'], [sidebarMark.bar, 'Bar']]) },
  workspaceMark: { label: 'Workspace highlight', control: () => pictureChoice('interface.workspaceMark',
    [[workspaceMark.soft, 'Softer mark'], [workspaceMark.name, 'Accent colour'], [workspaceMark.normal, 'Normal']]) },
  pulls: { label: 'Pull requests', control: () => seg('interface.sidebarPulls',
    [[sidebarPulls.row, 'Same line'], [sidebarPulls.line, 'Line below'], [sidebarPulls.off, OFF_LABEL]]) },
  cost: { label: 'Agent cost', control: () => seg('agents.costDisplay',
    [[costDisplay.cost, 'Dollars'], [costDisplay.tokens, 'Tokens'], [costDisplay.off, OFF_LABEL]]) },
  closed: { label: 'Recently closed Agents', control: () => seg('interface.recentlyClosedRows', choices(recentlyClosedRows.all, String)) },
});
