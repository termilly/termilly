// @ts-check
// How much of an agent shows in its terminal, and how: the Termilly view (js/compact.js) in three amounts, Minimal, Compact
// and Full, or Native, the agent's own screen. The view is each terminal's, picked in its title bar; the style the Termilly
// view is drawn in (css/agentview.css) and the view new terminals open in are Settings › Appearance › Agents.

import { state, isRemote } from './store.js';
import { SETTING_VALUES } from './constants.js';
import { ICONS } from './ui.js';

const { agentView, agentStyle } = SETTING_VALUES;

/** The Termilly view, as the view menu names it beside Native. */
export const TERMILLY_VIEW = Object.freeze({ label: 'Termilly', icon: ICONS.viewCompact, title: 'Your prompts and its answers, as a chat' });

/**
 * Each view as the title bar's button, its menu and Settings show it.
 * @type {readonly { view: string, label: string, icon: string, title: string }[]}
 */
export const VIEWS = Object.freeze([
  { view: agentView.minimal, label: 'Minimal', icon: ICONS.viewMinimal, title: 'Your prompts and the final answers' },
  { view: agentView.messages, label: 'Messages', icon: ICONS.viewMessages, title: 'Your prompts and everything the agent says' },
  { view: agentView.compact, label: 'Compact', icon: ICONS.viewCompact, title: 'A line per step' },
  { view: agentView.detailed, label: 'Full', icon: ICONS.viewDetailed, title: 'Each step with what it printed or changed' },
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
export const savedView = view => (view === agentView.compact ? true : view === agentView.full || !VIEWS.some(v => v.view === view) ? undefined : /** @type {Tab['compactView']} */ (view));

/**
 * Whether an amount shows the agent's steps: all but Minimal and Messages, which show only what is said.
 * @param {string} amount
 */
export const showsSteps = amount => amount !== agentView.minimal && amount !== agentView.messages;

/**
 * The view a new terminal's agent opens in, as the terminal keeps it. Full where the agent's session isn't on this computer
 * to read (a server, WSL, another computer's terminal), and for a team's members, whose terminals the run works in.
 * @param {Tab} tab
 */
export const openingView = tab => (tab.virtual || tab.team || isRemote(tab) ? undefined : savedView(state.settings.agents.openIn));

/** The Termilly view's amounts: every view but Native. */
export const AMOUNTS = Object.freeze(VIEWS.filter(v => v.view !== agentView.full));
/** Native, the agent's own screen. */
export const NATIVE = /** @type {typeof VIEWS[number]} */ (VIEWS.find(v => v.view === agentView.full));
/** @param {string | undefined} view */
const isAmount = view => AMOUNTS.some(v => v.view === view);

/** The amount each terminal's Termilly view last showed, for going back to it from Native (until the app restarts). @type {WeakMap<Tab, string>} */
const lastAmounts = new WeakMap();

/**
 * Notes the view a terminal leaves, so Termilly comes back in the same amount.
 * @param {Tab} tab
 * @param {string} view
 */
export function keepAmount(tab, view) {
  if (isAmount(view)) lastAmounts.set(tab, view);
}

/**
 * The amount the Termilly view shows, or would on Native: the last one, else the one new agents open in, else Minimal.
 * @param {Tab} tab
 */
export function amountFor(tab) {
  const now = pickedView(tab);
  if (isAmount(now)) return now;
  const opening = state.settings.agents.openIn;
  return lastAmounts.get(tab) ?? (isAmount(opening) ? opening : agentView.minimal);
}

/** The style the Termilly view is drawn in. */
export const styleNow = () => (agentStyle.all.includes(state.settings.agents.viewStyle) ? state.settings.agents.viewStyle : agentStyle.default);
