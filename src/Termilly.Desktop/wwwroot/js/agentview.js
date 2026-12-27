// @ts-check
// How much of an agent shows in its terminal, and how: the Chat view (js/compact.js) in three amounts, Minimal, Full and
// Custom (the kinds of line picked in Settings, js/customview.js), or Native, the agent's own screen. The view is each
// terminal's, picked in its title bar; the style the Chat view is drawn in (css/agentview.css), the view new terminals
// open in and Custom's picks are Settings › Appearance › Agents.

import { state, isRemote } from './store.js';
import { chatKind } from './chatagent.js';
import { SETTING_VALUES } from './constants.js';
import { ICONS } from './ui.js';
import { picksFor, pickOfStep, STEP_PICKS, DEFAULT_PICKS } from './customview.js';

const { agentView, agentStyle, stepGroups } = SETTING_VALUES;

/** The Chat view, as the view menu names it beside Native. */
export const CHAT_VIEW = Object.freeze({ label: 'Chat', icon: ICONS.viewCompact, title: 'Your prompts and its answers, as a chat' });

/**
 * Each view as the title bar's button, its menu and Settings show it.
 * @type {readonly { view: string, label: string, icon: string, title: string }[]}
 */
export const VIEWS = Object.freeze([
  { view: agentView.minimal, label: 'Minimal', icon: ICONS.viewMinimal, title: 'Your prompts and the final answers' },
  { view: agentView.detailed, label: 'Full', icon: ICONS.viewDetailed, title: 'Each step with what it printed or changed' },
  { view: agentView.custom, label: 'Custom', icon: ICONS.viewCustom, title: 'The lines picked in Settings' },
  { view: agentView.full, label: 'Native', icon: ICONS.viewFull, title: 'The agent’s own screen' },
]);

/** @param {unknown} view */
const isView = view => VIEWS.some(v => v.view === view);

/**
 * The view picked for a terminal: none saved is Native. One saved that is no view now (Tools, saved as true, and
 * Messages, which Custom took the place of) is Custom.
 * @param {Tab} tab
 * @returns {string} one of SETTING_VALUES.agentView
 */
export const pickedView = tab => (!tab.compactView ? agentView.full : isView(tab.compactView) ? /** @type {string} */ (tab.compactView) : agentView.custom);

/**
 * A view as a terminal keeps it: none for Native.
 * @param {string} view
 * @returns {Tab['compactView']}
 */
export const savedView = view => (view === agentView.full || !isView(view) ? undefined : /** @type {Tab['compactView']} */ (view));

/**
 * The picks a terminal's Custom view shows: its agent's own when that agent is set apart, else the ones for all agents.
 * @param {Tab} tab
 */
export const picksOf = tab => picksFor(state.settings.agents.customView, chatKind(tab));

/**
 * Whether a view shows the agent's steps: Full, and Custom with a kind of step picked.
 * @param {{ amount?: string, picks?: Readonly<ViewPicks> }} how
 */
export const showsSteps = ({ amount, picks = DEFAULT_PICKS }) => amount === agentView.detailed || (amount === agentView.custom && STEP_PICKS.some(p => picks[p]));

/**
 * Whether a view shows one step: Full, and Custom with that step's kind picked.
 * @param {{ amount?: string, picks?: Readonly<ViewPicks> }} how
 * @param {{ verb?: string | null }} step
 */
export const showsStep = ({ amount, picks = DEFAULT_PICKS }, step) => amount === agentView.detailed || (amount === agentView.custom && picks[pickOfStep(step)]);

/**
 * The view a new terminal's agent opens in, as the terminal keeps it. Full where the agent's session isn't on this computer
 * to read (a server, WSL, another computer's terminal), and for a team's members, whose terminals the run works in.
 * @param {Tab} tab
 */
export const openingView = tab => (tab.virtual || tab.team || isRemote(tab) ? undefined : savedView(state.settings.agents.openIn));

/** The Chat view's amounts: every view but Native. */
export const AMOUNTS = Object.freeze(VIEWS.filter(v => v.view !== agentView.full));
/** Native, the agent's own screen. */
export const NATIVE = /** @type {typeof VIEWS[number]} */ (VIEWS.find(v => v.view === agentView.full));
/** @param {string | undefined} view */
const isAmount = view => AMOUNTS.some(v => v.view === view);

/** The amount each terminal's Chat view last showed, for going back to it from Native (until the app restarts). @type {WeakMap<Tab, string>} */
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
 * The amount the Chat view shows, or would on Native: the last one, else the one new agents open in, else Minimal.
 * @param {Tab} tab
 */
export function amountFor(tab) {
  const now = pickedView(tab);
  if (isAmount(now)) return now;
  const opening = state.settings.agents.openIn;
  return lastAmounts.get(tab) ?? (isAmount(opening) ? opening : agentView.minimal);
}

/** The style the Chat view is drawn in. */
export const styleNow = () => (agentStyle.all.includes(state.settings.agents.viewStyle) ? state.settings.agents.viewStyle : agentStyle.default);
/** How it groups the steps it shows (js/compactgroups.js). */
export const groupsNow = () => (stepGroups.all.includes(state.settings.agents.stepGroups) ? state.settings.agents.stepGroups : stepGroups.default);
