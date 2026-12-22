// @ts-check
// A team member's effort in Settings › Teams: the levels its agent's model takes, as the agent picker knows them
// (js/agentpicker.js modelsOf), and the four-bar meter beside its name.

import { escapeHtml } from './ui.js';
import { modelsOf } from './agentpicker.js';
import { effortLabel, CLAUDE_EFFORTS, DEFAULT_MODEL_LABEL } from './agentmodels.js';

/** @typedef {import('./agentpickrules.js').PickModel} PickModel */
/** @typedef {{ agent: string, model: string, effort?: string }} Pick */

/** How many bars the meter has. */
const METER_BARS = 4;
/** Each agent's models with their efforts, once read; an agent being read has an empty list meanwhile. @type {Map<string, readonly PickModel[]>} */
const known = new Map();

/**
 * Reads an agent's models once, then runs `then` so the page shows their efforts.
 * @param {string} agent
 * @param {() => void} then
 */
export function learnEfforts(agent, then) {
  if (known.has(agent)) return;
  known.set(agent, []);
  // A list that can't be read leaves the agent with its default effort only, as the Implement window does.
  modelsOf(agent).catch(() => []).then(list => {
    known.set(agent, list);
    then();
  });
}

/** The efforts a member's model takes, least first; none while unknown or when it takes none. @param {Pick} m */
export const effortsOf = m => known.get(m.agent)?.find(x => x.id === m.model)?.efforts ?? [];

/** What an effort is called; none is the agent's own. @param {string | undefined} effort */
export const effortWord = effort => (effort ? effortLabel(effort) ?? effort : DEFAULT_MODEL_LABEL);

/**
 * The efforts to pick from, by the value saved: the agent's own first, and the one kept even when the model doesn't
 * list it (so opening a member never changes it).
 * @param {Pick} m
 * @returns {Record<string, string>}
 */
export function effortChoices(m) {
  const levels = [...effortsOf(m)];
  if (m.effort && !levels.includes(m.effort)) levels.push(m.effort);
  return Object.fromEntries([['', effortWord('')], ...levels.map(level => [level, effortWord(level)])]);
}

/** How many bars an effort lights: its place among the model's levels (Claude's, while those are unknown). @param {Pick} m */
function litBars(m) {
  if (!m.effort) return 0;
  const listed = effortsOf(m);
  const levels = listed.includes(m.effort) ? listed : CLAUDE_EFFORTS;
  const at = levels.indexOf(m.effort);
  return at < 0 ? METER_BARS : Math.max(1, Math.ceil(((at + 1) / levels.length) * METER_BARS));
}

/** The meter alone. @param {Pick} m */
export function effortMeterHtml(m) {
  const lit = litBars(m);
  return `<span class="tm-meter" aria-hidden="true">${Array.from({ length: METER_BARS }, (_, i) => `<i${i < lit ? ' class="on"' : ''}></i>`).join('')}</span>`;
}

/** The meter and the effort's name. @param {Pick} m */
export const effortHtml = m => `${effortMeterHtml(m)}<span>${escapeHtml(effortWord(m.effort))}</span>`;
