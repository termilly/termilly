// @ts-check
// How a team in Settings › Teams is drawn (js/teamform.js holds it and takes its changes): its name as a picker of the
// teams, its members as a table (only when each starts is the team's), what waits for your OK beside its limits, and
// the house rules.

import { escapeHtml, ICONS } from './ui.js';
import { select, modelChoices, STARTS_WORD } from './teamfields.js';
import { specialistStarts, noPlanHtml } from './teamspecialist.js';
import { roleIconHtml, roleLine } from './teamroles.js';
import { effortHtml } from './teameffort.js';
import { shownLine, lineName } from './teamlines.js';
import { TEAM_AGENT_LOOK, agentBadge, splitsIntoTasks } from './teamviews.js';
import { MINUS_ICON, PLUS_ICON } from './zoomrules.js';

/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */
/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {'buildersAtOnce' | 'costLimit' | 'sleepAfterMinutes'} LimitKey */

/** A line's start picker, by class. */
export const STARTS_PICK = 'tm-starts';
/** How far a limit's - and + go. @type {Readonly<Record<LimitKey, number>>} */
export const LIMIT_STEP = Object.freeze({ buildersAtOnce: 1, costLimit: 1, sleepAfterMinutes: 5 });
/** The three things a team can ask your OK for, in the form's order. @type {readonly ['plan' | 'land' | 'goal', string][]} */
const ASKS = Object.freeze([['plan', 'The plan starts'], ['land', 'Each task is accepted'], ['goal', 'The run is finished']]);
const HOUSE_HINT = 'Sent to every member, before its own instructions.';
/** What the table's columns hold; the last has the member's menu. */
const HEADS = Object.freeze(['Member', 'Agent', 'Model', 'Effort', 'Starts', '']);
/** A step's direction. */
const LESS = -1;
const MORE = 1;

/** "3 members". @param {number} n */
const membersCount = n => `${n} ${n === 1 ? 'member' : 'members'}`;

/** A member as a row of the table. @param {TeamMemberSpec} line @param {number} i */
function memberRow(line, i) {
  const m = shownLine(line);
  const look = /** @type {Record<string, { name: string }>} */ (TEAM_AGENT_LOOK)[m.agent];
  const starts = m.specialist ? specialistStarts(m) : select(STARTS_WORD, m.starts, STARTS_PICK, 'Starts');
  const name = lineName(line);
  return `<div class="tm-mem-row" data-row="${i}"><span class="tm-who">${roleIconHtml(m)}<span class="tm-who-text"><b>${escapeHtml(name)}</b><small>${escapeHtml(roleLine(m))}</small></span></span>
    <span class="tm-cell">${agentBadge(m.agent)}<span>${escapeHtml(look?.name ?? m.agent)}</span></span>
    <span class="tm-cell"><span>${escapeHtml(modelChoices(m)[m.model] ?? m.model)}</span></span><span class="tm-cell">${effortHtml(m)}</span>${starts}
    <button class="pane-btn" data-tm-line-more="${i}" title="Member options" aria-label="Options for ${escapeHtml(name)}" aria-haspopup="menu">${ICONS.more}</button></div>`;
}

/** The members, or what to do when there are none. @param {TeamDefinition} t */
const membersHtml = t => `<div class="tm-mem-table"><div class="tm-mem-row head">${HEADS.map(h => `<span>${h}</span>`).join('')}</div>
  ${t.members.map(memberRow).join('') || '<p class="tm-hint tm-empty">Add members to start building this team.</p>'}</div>${noPlanHtml(t.members.map(shownLine))}`;

/**
 * A limit: its words, then - its number + and its unit.
 * @param {TeamDefinition} t
 * @param {{ key: LimitKey, label: string, unit: string, title: string, off?: string }} limit off: why it can't matter for this team
 */
function limitRow(t, { key, label, unit, title, off }) {
  const step = (/** @type {number} */ by, /** @type {string} */ icon, /** @type {string} */ word) => `<button data-tm-step="${key}" data-tm-by="${by}" title="${word}" aria-label="${word} ${label}"${off ? ' disabled' : ''}>${icon}</button>`;
  return `<div class="tm-set-row${off ? ' off' : ''}" title="${off ?? title}"><span>${label}${off ? `<i class="tm-num-note">${off}</i>` : ''}</span>
    <span class="tm-num"><span class="size-control tm-step">${step(LESS, MINUS_ICON, 'Less')}<input class="field" data-tm-num="${key}" type="number" value="${off ? 1 : t[key]}" aria-label="${label}"${off ? ' disabled' : ''}>${step(MORE, PLUS_ICON, 'More')}</span><i>${unit}</i></span></div>`;
}

/** Builders at once is off without an Orchestrator, whose split of the goal into tasks gives a second builder work. @param {TeamDefinition} t */
const limitsHtml = t => [
  { key: /** @type {LimitKey} */ ('buildersAtOnce'), label: 'Builders at once', unit: '', title: 'How many builders work at the same time',
    off: splitsIntoTasks(t.members.map(shownLine)) ? undefined : 'Needs an Orchestrator' },
  { key: /** @type {LimitKey} */ ('costLimit'), label: 'Pause at a cost of', unit: '$', title: '0 for no limit' },
  { key: /** @type {LimitKey} */ ('sleepAfterMinutes'), label: 'Idle members sleep after', unit: 'min', title: '0 for never' },
].map(limit => limitRow(t, limit)).join('');

/**
 * @param {TeamDefinition} t
 * @param {{ isSaved: boolean }} shown isSaved: not a new team, so its menu has Duplicate and Delete
 */
export function formHtml(t, { isSaved }) {
  const oks = ASKS.map(([key, words]) => `<button class="tm-check-line tm-set-row" role="switch" aria-checked="${t.asks[key]}" data-tm-ask="${key}"><span>${words}</span><span class="switch"><span></span></span></button>`).join('');
  return `<div class="tm-form"><div class="tm-team-head"><button class="tm-team-switch" data-tm-pick-team aria-haspopup="menu" title="Switch team"><b>${escapeHtml(t.name)}</b>${ICONS.chevronDown}</button>
    <span class="tm-hint">${membersCount(t.members.length)}</span><button class="btn" data-tm-add-members>${ICONS.plus}Add members</button>
    <button class="pane-btn" data-tm-more${isSaved ? '' : ' data-tm-unsaved'} title="Team options" aria-label="Team options" aria-haspopup="menu">${ICONS.more}</button></div>
    ${membersHtml(t)}
    <div class="tm-set-cols"><div><h4>Ask me before</h4>${oks}</div><div><h4>Limits</h4>${limitsHtml(t)}</div></div>
    <div class="tm-rules"><h4>House rules</h4><span class="tm-hint">${HOUSE_HINT}</span>
    <textarea class="field tm-text tm-house" aria-label="House rules" rows="4" spellcheck="false">
${escapeHtml(t.houseRules ?? '')}</textarea></div></div>`;
}
