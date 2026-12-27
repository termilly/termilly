// @ts-check
// What the agent picker shows (js/agentpicker.js; research/mockups/reviewer-picker A): a line on top saying who is
// picked in full, the agents as tabs with one agent's models under them, the effort slider named after the model it
// sets, and Reset back to the pick Termilly makes itself. Pure, so the tests can load it on its own.

import { agentKind } from './agentkinds.js';
import { effortLabel } from './agentmodels.js';
import { escapeHtml } from './ui.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {{ id: string, name: string, efforts: readonly string[] }} PickModel id: '' for the agent's own */
/**
 * @typedef {object} PickerView
 * @property {{ name: string, parts: string }} who the agent picked, and its model and effort in words
 * @property {boolean} reset whether Reset is offered: the pick isn't Termilly's own
 * @property {boolean} resets whether there is a pick of Termilly's own to go back to at all
 * @property {{ kind: string, label: string, on: boolean }[]} tabs the agents, the one shown on
 * @property {{ label: string, picked: boolean, pick: AgentPick }[]} rows the shown agent's models, and what each picks
 * @property {{ levels: readonly string[], current: string, of: string } | null} slider the picked model's efforts, the
 *   one picked ('' for its own) and what the model is called; null where no effort can be set
 */

/** What the line on top's button says, and what stands there for Termilly's own pick. */
export const RESET_LABEL = 'Reset';
export const OWN_PICK_LABEL = 'Termilly’s pick';
/** What the menu adds to the agent already in the terminal. */
const HERE = 'in this terminal';
/** What the line on top says of an agent picked with nothing more. */
const OWN_MODEL = 'its own model';
const DOT = ' · ';

/** The picker's parts, by what a click on them does. */
export const PICKER = Object.freeze({ reset: 'data-reset', agent: 'data-agent' });

/** @param {AgentPick} a @param {AgentPick} b */
const same = (a, b) => a.agent === b.agent && a.model === b.model && a.effort === b.effort;

/**
 * What the picker shows.
 * @param {object} now
 * @param {Readonly<Record<string, readonly PickModel[]>>} now.models each agent offered, with its models
 * @param {AgentPick} now.pick the one picked
 * @param {string} now.shown the agent whose tab is open
 * @param {AgentPick | null} [now.own] the pick Termilly makes itself, which Reset goes back to
 * @param {string | null} [now.here] the agent in this terminal
 * @param {boolean} [now.hereOnly] it is one row (it goes on in its own session, with its own model)
 * @returns {PickerView}
 */
export function pickerView({ models, pick, shown, own = null, here = null, hereOnly = false }) {
  const inSession = (/** @type {string} */ kind) => hereOnly && kind === here;
  const model = inSession(pick.agent) ? undefined : models[pick.agent]?.find(m => m.id === pick.model);
  const short = agentKind(shown).short;
  const rows = inSession(shown)
    ? [{ label: `${short}${DOT}${HERE}`, picked: pick.agent === shown, pick: { agent: shown, model: '', effort: '' } }]
    : (models[shown] ?? []).map(m => ({
      label: m.name, picked: pick.agent === shown && pick.model === m.id,
      pick: { agent: shown, model: m.id, effort: m.efforts.includes(pick.effort) ? pick.effort : '' },
    }));
  const parts = inSession(pick.agent) ? HERE : [pick.model ? model?.name ?? pick.model : '', effortLabel(pick.effort) ?? ''].filter(Boolean).join(DOT);
  return {
    who: { name: agentKind(pick.agent).name, parts: parts || OWN_MODEL },
    reset: !!own && !same(pick, own),
    resets: !!own,
    tabs: Object.keys(models).map(kind => ({ kind, label: agentKind(kind).short, on: kind === shown })),
    rows,
    slider: shown === pick.agent && model?.efforts.length
      ? { levels: model.efforts, current: model.efforts.includes(pick.effort) ? pick.effort : '', of: model.id ? model.name : `${short}’s own model` }
      : null,
  };
}

/**
 * The picker's top: who is picked, the way back, and the agents' tabs.
 * @param {PickerView} view
 * @param {string} title what is picked ("Reviewer"); '' to say only who
 */
export function pickerHeaderHtml(view, title) {
  const back = view.reset
    ? `<button type="button" class="link-btn agent-pick-back" ${PICKER.reset}>${RESET_LABEL}</button>`
    : view.resets ? `<span class="agent-pick-back">${OWN_PICK_LABEL}</span>` : '';
  const tabs = view.tabs.map(tab => `<button type="button" role="tab" aria-selected="${tab.on}"${tab.on ? ' class="on"' : ''} ${PICKER.agent}="${escapeHtml(tab.kind)}">${escapeHtml(tab.label)}</button>`).join('');
  return `<div class="agent-pick-who">${title ? `<span class="agent-pick-title">${escapeHtml(title)}</span>` : ''}<b>${escapeHtml(view.who.name)}</b>`
    + `<span class="agent-pick-parts">${escapeHtml(view.who.parts)}</span>${back}</div>`
    + `<div class="seg wide" role="tablist">${tabs}</div>`;
}
