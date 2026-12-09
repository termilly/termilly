// @ts-check
// How much of an agent shows in its terminal, and how: the Termilly view (js/compact.js) in three amounts, Minimal, Compact
// and Detailed, or Native, the agent's own screen. The view is each terminal's, picked in its title bar; the style the Termilly
// view is drawn in (css/agentview.css) and the view new terminals open in are Settings › Terminal › Agents'.

import { state, isRemote } from './store.js';
import { SETTING_VALUES } from './constants.js';
import { ICONS } from './ui.js';

const { agentView, agentStyle } = SETTING_VALUES;

/** The heading over the Termilly view's amounts in the title bar's menu. */
export const TERMILLY_VIEW = 'Termilly';

/**
 * Each view as the title bar's button, its menu and Settings show it.
 * @type {readonly { view: string, label: string, icon: string, title: string }[]}
 */
export const VIEWS = Object.freeze([
  { view: agentView.minimal, label: 'Minimal', icon: ICONS.viewMinimal, title: 'Your prompts and the final answers' },
  { view: agentView.compact, label: 'Compact', icon: ICONS.viewCompact, title: 'A line per step' },
  { view: agentView.detailed, label: 'Detailed', icon: ICONS.viewDetailed, title: 'Each step with what it printed or changed' },
  { view: agentView.full, label: 'Native', icon: ICONS.viewFull, title: 'The agent’s own screen' },
]);

/**
 * The view picked for a terminal (Compact is saved as true, as before there were others).
 * @param {Tab} tab
 * @returns {string} one of SETTING_VALUES.agentView
 */
export const pickedView = tab => (tab.compactView === true ? agentView.compact : tab.compactView || agentView.full);

/**
 * A view as a terminal keeps it: none for Full.
 * @param {string} view
 * @returns {Tab['compactView']}
 */
export const savedView = view => (view === agentView.compact ? true : view === agentView.minimal || view === agentView.detailed ? view : undefined);

/**
 * The view a new terminal's agent opens in, as the terminal keeps it. Full where the agent's session isn't on this computer
 * to read (a server, WSL, another computer's terminal), and for a team's members, whose terminals the run works in.
 * @param {Tab} tab
 */
export const openingView = tab => (tab.virtual || tab.team || isRemote(tab) ? undefined : savedView(state.settings.agents.openIn));

/** The style the Termilly view is drawn in. */
export const styleNow = () => (agentStyle.all.includes(state.settings.agents.viewStyle) ? state.settings.agents.viewStyle : agentStyle.default);
