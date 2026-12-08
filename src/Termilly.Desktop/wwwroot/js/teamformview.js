// @ts-check
// How a team in Settings › Teams is drawn (js/teamform.js holds it and takes its changes): its name as the title, its
// members as a table of plain words, what waits for your OK beside its limits, and the house rules.

import { escapeHtml, ICONS } from './ui.js';
import { TEAM_ROLE } from './constants.js';
import { teams } from './teamstate.js';
import { select, modelChoices, STARTS_WORD } from './teamfields.js';
import { specialistRole, specialistStarts, noPlanHtml } from './teamspecialist.js';
import { isOpen, instructionsCell, editorHtml } from './teaminstructions.js';
import { TEAM_AGENT_LOOK, splitsIntoTasks } from './teamviews.js';

/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */
/** @typedef {'buildersAtOnce' | 'costLimit' | 'sleepAfterMinutes'} LimitKey */

/** A role's name. @param {string} role */
const roleWord = role => role.charAt(0).toUpperCase() + role.slice(1);
/** "Start from" with no members. */
export const EMPTY = 'empty';
/** What "Start from" calls a team with no members. */
const EMPTY_LABEL = 'Empty';
/** A member's role, agent and start pickers, by class. */
export const ROLE_PICK = 'tm-role';
export const AGENT_PICK = 'tm-agent';
export const STARTS_PICK = 'tm-starts';
/** The three things a team can ask your OK for, in the form's order. @type {readonly ['plan' | 'land' | 'goal', string][]} */
const ASKS = Object.freeze([['plan', 'The plan starts'], ['land', 'Each task is accepted'], ['goal', 'The run is finished']]);
/** The class of House rules once its field shows. */
export const RULES_OPEN = 'rules-open';
/** The one line beside Add house rules. */
const HOUSE_HINT = 'Sent to every member, before its own instructions.';
/** What the table's columns hold; the last has Remove. */
const HEADS = Object.freeze(['Member', 'Agent', 'Model', 'Starts', 'Instructions', '']);

/** A member as a row of the table. @param {import('./teamstate.js').TeamMemberSpec} m @param {number} i */
function memberRow(m, i) {
  const roles = Object.fromEntries(Object.values(TEAM_ROLE).map(r => [r, roleWord(r)]));
  const agents = Object.fromEntries(Object.entries(TEAM_AGENT_LOOK).map(([agent, look]) => [agent, look.name]));
  const { specialist } = m;
  const role = specialist ? specialistRole({ ...m, specialist }) : select(roles, m.role, ROLE_PICK);
  const starts = specialist ? specialistStarts(m) : select(STARTS_WORD, m.starts, STARTS_PICK);
  return `<div class="tm-mem-row${isOpen(i) ? ' open' : ''}" data-row="${i}">${role}${select(agents, m.agent, AGENT_PICK)}
    ${select(modelChoices(m), m.model, 'tm-model')}${starts}${instructionsCell(m, i)}
    <button class="pane-btn" data-tm-remove="${i}" title="Remove">${ICONS.close}</button></div>${editorHtml(m, i)}`;
}

/** A limit: its words, then its number and unit. @param {TeamDefinition} t @param {LimitKey} key @param {string} label @param {string} unit @param {string} title @param {number} min */
const limitRow = (t, key, label, unit, title, min) => `<label class="tm-set-row" title="${title}"><span>${label}</span><span class="tm-num">
  <input class="field" data-tm-num="${key}" type="number" min="${min}" value="${t[key]}"><i>${unit}</i></span></label>`;

/**
 * Builders at once: off without an Orchestrator, whose split of the goal into tasks is what gives a second builder
 * work. What was set is kept for when one is added.
 * @param {TeamDefinition} t
 */
export const buildersHtml = t => `<div data-tm-builders>${splitsIntoTasks(t.members)
  ? limitRow(t, 'buildersAtOnce', 'Builders at once', '', 'How many builders work at the same time', 1)
  : `<label class="tm-set-row off" title="Without an Orchestrator the goal is one task"><span>Builders at once<i class="tm-num-note">Needs an Orchestrator</i></span>
  <span class="tm-num"><input class="field" type="number" value="1" disabled><i></i></span></label>`}</div>`;

/** "Start from" for a new team: the teams there are, or none. @param {string} startedFrom */
function templatesHtml(startedFrom) {
  const options = [...teams.list.map(t => [t.id, t.name]), [EMPTY, EMPTY_LABEL]];
  return `<div class="tm-label">Start from<div class="seg tm-templates">${options.map(([id, name]) => `<button data-tm-from-team="${escapeHtml(id)}" class="${id === startedFrom ? 'on' : ''}">${escapeHtml(name)}</button>`).join('')}</div></div>`;
}

/** The members, then what adds one. @param {TeamDefinition} t */
const membersHtml = t => `<div class="tm-mem-table"><div class="tm-mem-row head">${HEADS.map(h => `<span>${h}</span>`).join('')}</div>
  ${t.members.map(memberRow).join('')}<div class="tm-adds"><button class="tm-add-member" data-tm-add>${ICONS.plus}Add member</button><button class="tm-add-member" data-tm-add-specialist>${ICONS.plus}Add specialist</button></div>
  ${noPlanHtml(t.members)}</div>`;

/** House rules: one line that opens the field, or the field. @param {TeamDefinition} t @param {boolean} open */
const rulesHtml = (t, open) => `<div class="tm-rules${open ? ` ${RULES_OPEN}` : ''}"><button class="tm-add-member" data-tm-open-rules>${ICONS.plus}Add house rules</button>
  <h4>House rules</h4><span class="tm-hint">${HOUSE_HINT}</span>
  <textarea class="field tm-text tm-house" aria-label="House rules" rows="4" spellcheck="false">
${escapeHtml(t.houseRules ?? '')}</textarea></div>`;

/**
 * @param {TeamDefinition} t
 * @param {{ isSaved: boolean, startedFrom: string, rulesOpen: boolean }} shown isSaved: not a new team, so it can be
 *   duplicated and deleted; startedFrom: the team a new one's members come from
 */
export function formHtml(t, { isSaved, startedFrom, rulesOpen }) {
  const oks = ASKS.map(([key, words]) => `<button class="tm-check-line tm-set-row" role="switch" aria-checked="${t.asks[key]}" data-tm-ask="${key}"><span>${words}</span><span class="switch"><span></span></span></button>`).join('');
  return `<div class="tm-form"><div class="tm-title"><input class="field tm-team-name" value="${escapeHtml(t.name)}" aria-label="Name" title="Rename" spellcheck="false">
    ${isSaved ? `<button class="pane-btn" data-tm-more title="Duplicate, Delete" aria-label="Duplicate, Delete" aria-haspopup="menu">${ICONS.more}</button>` : ''}</div>
    ${isSaved ? '' : templatesHtml(startedFrom)}${membersHtml(t)}
    <div class="tm-set-cols"><div><h4>Ask me before</h4>${oks}</div>
      <div><h4>Limits</h4>${buildersHtml(t)}${limitRow(t, 'costLimit', 'Pause at a cost of', '$', '0 for no limit', 0)}${limitRow(t, 'sleepAfterMinutes', 'Idle members sleep after', 'min', '0 for never', 0)}</div></div>
    ${rulesHtml(t, rulesOpen)}</div>`;
}
