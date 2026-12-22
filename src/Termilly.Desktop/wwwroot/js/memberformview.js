// @ts-check
// How Settings › Teams › Team members is drawn (js/memberform.js holds the member and takes its changes): the saved
// members as a list, and the one picked as a form, with the teams a change reaches.

import { escapeHtml, ICONS } from './ui.js';
import { teams } from './teamstate.js';
import { SPECIALIST_FIELD } from './constants.js';
import { select, modelChoices, STARTS_WORD } from './teamfields.js';
import { roleIconHtml, roleLine, roleChoices } from './teamroles.js';
import { effortChoices } from './teameffort.js';
import { TEAM_AGENT_LOOK } from './teamviews.js';
import { TEAM_ICON } from './teamicon.js';
import { worksAsHtml, specialistStarts, specialistFieldsHtml } from './teamspecialist.js';
import { instructionsHtml } from './teaminstructions.js';
import { MEMBER_PICK } from './memberform.js';

/** @typedef {import('./teamstate.js').TeamMember} TeamMember */
/** @typedef {import('./teamstate.js').TeamDefinition} TeamDefinition */

/** The longest name a member takes. */
const NAME_LENGTH = 40;
/** Each agent by its name, for its picker. */
const agentChoices = () => Object.fromEntries(Object.entries(TEAM_AGENT_LOOK).map(([agent, look]) => [agent, look.name]));

/** A member in the list. @param {TeamMember} m @param {string} shownId */
const listRowHtml = (m, shownId) => `<button class="mf-pick${m.id === shownId ? ' on' : ''}" data-mf-pick="${escapeHtml(m.id)}">${roleIconHtml(m)}
  <span class="tm-who-text"><b>${escapeHtml(m.name)}</b><small>${escapeHtml(roleLine(m))}</small></span></button>`;

/** What each of the member's fields is called. */
const FIELD_NAME = Object.freeze({ name: 'Member name', role: 'Role', agent: 'Agent', model: 'Model', effort: 'Effort', starts: 'Default start' });

/** A field with its name over it. @param {string} label @param {string} control */
const labelled = (label, control) => `<label class="tm-label">${label}${control}</label>`;

/** A picker with its name over it. @param {string} label @param {Record<string, string>} options @param {string} picked @param {string} cls */
const picker = (label, options, picked, cls) => labelled(label, select(options, picked, cls, label));

/** The member's own fields: name, role, agent, model, effort and default start. @param {TeamMember} m */
function fieldsHtml(m) {
  const role = m.specialist ? worksAsHtml(m) : picker(FIELD_NAME.role, roleChoices(), m.role, MEMBER_PICK.role);
  const starts = m.specialist ? `<div class="tm-label">${FIELD_NAME.starts}${specialistStarts(m)}</div>`
    : picker(FIELD_NAME.starts, STARTS_WORD, m.starts, MEMBER_PICK.starts);
  return `<div class="mf-fields">
    ${labelled(FIELD_NAME.name, `<input class="field" data-mf-field="${SPECIALIST_FIELD.name}" maxlength="${NAME_LENGTH}" value="${escapeHtml(m.name)}" placeholder="${FIELD_NAME.name}" spellcheck="false">`)}
    ${role}${picker(FIELD_NAME.agent, agentChoices(), m.agent, MEMBER_PICK.agent)}
    ${picker(FIELD_NAME.model, modelChoices(m), m.model, MEMBER_PICK.model)}
    ${picker(FIELD_NAME.effort, effortChoices(m), m.effort ?? '', MEMBER_PICK.effort)}${starts}</div>`;
}

/** The teams a change reaches, each a way to it. @param {TeamDefinition[]} using @param {boolean} isNew */
function usesHtml(using, isNew) {
  const count = using.length === 1 ? '1 team' : `${using.length} teams`;
  const line = isNew ? 'Can be added to teams once it’s saved' : using.length ? `Changes apply to ${count}` : 'In no team yet';
  return `<div class="mf-uses"><span class="tm-hint">${line}</span><div class="mf-chips">${using
    .map(t => `<button class="mf-chip" data-mf-team="${escapeHtml(t.id)}">${TEAM_ICON}${escapeHtml(t.name)}</button>`).join('')}</div></div>`;
}

/**
 * The picked member's form.
 * @param {TeamMember} m
 * @param {{ isNew: boolean, using: TeamDefinition[] }} shown
 */
function formHtml(m, { isNew, using }) {
  const title = isNew ? 'New member' : m.name;
  const more = isNew ? '' : `<button class="pane-btn" data-mf-more title="Member options" aria-label="Member options" aria-haspopup="menu">${ICONS.more}</button>`;
  const specialist = m.specialist ? specialistFieldsHtml({ ...m, specialist: m.specialist }) : '';
  return `<div class="mf-form"><div class="mf-head">${roleIconHtml(m)}<h3>${escapeHtml(title)}</h3>${more}</div>
    ${fieldsHtml(m)}${specialist}${instructionsHtml(m)}${usesHtml(using, isNew)}
    <div class="mf-foot"><button class="btn" data-mf-reset>Reset</button><button class="btn primary" data-mf-save>${ICONS.tick}${isNew ? 'Save member' : 'Save changes'}</button></div></div>`;
}

/**
 * The tab: the list, then the member picked, or why there's none.
 * @param {TeamMember | null} m the member shown
 * @param {{ isNew: boolean, using: TeamDefinition[] }} shown
 */
export function membersViewHtml(m, shown) {
  const list = teams.members.map(x => listRowHtml(x, m?.id ?? '')).join('');
  const newRow = shown.isNew && m ? `<button class="mf-pick on">${roleIconHtml(m)}<span class="tm-who-text"><b>New member</b><small>${escapeHtml(roleLine(m))}</small></span></button>` : '';
  return `<div class="mf"><div class="mf-list">${list}${newRow}</div>
    ${m ? formHtml(m, shown) : '<p class="tm-hint mf-none">No team members yet. Add one with New member.</p>'}</div>`;
}
