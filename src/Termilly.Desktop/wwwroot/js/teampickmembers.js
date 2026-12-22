// @ts-check
// The dialogs of Settings › Teams' Teams tab: Add members and New team list the saved members a team can take, to tick
// (js/teamlines.js says which), and Rename asks a team's name. A team's name is one of a kind.

import { escapeHtml } from './ui.js';
import { modal, DIALOG_ERROR } from './dialogs.js';
import { teams } from './teamstate.js';
import { addable } from './teamlines.js';
import { roleIconHtml, roleLine, roleWord } from './teamroles.js';
import { effortWord } from './teameffort.js';
import { modelChoices } from './teamfields.js';
import { TEAM_AGENT_LOOK } from './teamviews.js';

/** @typedef {import('./teamstate.js').TeamMemberSpec} TeamMemberSpec */
/** @typedef {import('./teamlines.js').Addable} Addable */
/** @typedef {{ name: string, ids: string[] }} Picked */

/** The dialogs' class (css/teamsettings.css). */
const DIALOG_CLASS = 'tm-pick-dialog';
/** The longest name a team takes. */
const NAME_LENGTH = 40;
const NAME_FIELD = '[data-pm-name]';
const OK_BUTTON = '[data-ok]';
/** Rename, in the team's menu and on the dialog's button. */
export const RENAME = 'Rename';

/**
 * Why a team can't have this name, or null when it can: none, or another team's.
 * @param {string} name
 * @param {string[]} taken the other teams' names
 */
export function nameProblem(name, taken) {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return 'Give the team a name.';
  return taken.some(t => t.trim().toLowerCase() === wanted) ? 'There’s a team with that name already.' : null;
}

/** The other teams' names. @param {string} [except] the team being renamed */
const namesBut = except => teams.list.filter(t => t.id !== except).map(t => t.name);

/** A member's agent, model and effort in words. @param {import('./teamstate.js').TeamMember} m */
const detailsOf = m => [/** @type {Record<string, { name: string }>} */ (TEAM_AGENT_LOOK)[m.agent]?.name ?? m.agent, modelChoices(m)[m.model] ?? m.model, effortWord(m.effort)].join(' · ');

/** A member to tick. @param {Addable} a */
const choiceHtml = ({ member: m, takenBy }) => `<label class="pm-row"${takenBy ? ` title="The team has a ${roleWord(takenBy)}"` : ''}>${roleIconHtml(m)}
  <span class="pm-text"><span><b>${escapeHtml(m.name)}</b> · ${escapeHtml(roleLine(m))}</span><small>${escapeHtml(detailsOf(m))}</small></span>
  <input type="checkbox" value="${escapeHtml(m.id)}"${takenBy ? ' disabled' : ''}></label>`;

/** The dialog's own field for a name. @param {string} value */
const nameHtml = value => `<label class="tm-label">Team name<input class="field" data-pm-name maxlength="${NAME_LENGTH}" value="${escapeHtml(value)}" autofocus spellcheck="false"></label>`;

/**
 * The members a team can take, ticked here; resolves with them (and the name, for a new team), or null.
 * @param {{ lines: TeamMemberSpec[], create: boolean }} what lines: the team's; create: a new team, which needs a name
 * @returns {Promise<Picked | null>}
 */
export function pickMembers({ lines, create }) {
  const choices = addable(lines, teams.members);
  const title = create ? 'New team' : 'Add members';
  const sub = choices.length ? 'Choose saved members. A change to a member reaches every team it’s in.' : 'Every saved member is in this team. Make another on the Team members tab.';
  const html = `<h3>${title}</h3>${create ? nameHtml('') : ''}<p class="dialog-sub">${sub}</p>
    <div class="pm-list">${choices.map(choiceHtml).join('')}</div><p class="dialog-error" role="alert" hidden></p>
    <div class="dialog-actions"><span class="pm-count">0 selected</span><button class="btn" data-cancel>Cancel</button>
    <button class="btn primary" data-ok disabled>${create ? 'Create team' : 'Add members'}</button></div>`;
  return modal(DIALOG_CLASS, html, (dialog, close) => {
    const ticked = () => [.../** @type {NodeListOf<HTMLInputElement>} */ (dialog.querySelectorAll('.pm-row input:checked'))].map(box => box.value);
    dialog.addEventListener('change', () => showPicked(dialog, lines, ticked()));
    const submit = () => {
      const ids = ticked();
      const name = /** @type {HTMLInputElement | null} */ (dialog.querySelector(NAME_FIELD))?.value.trim() ?? '';
      const problem = create ? nameProblem(name, namesBut()) : null;
      if (problem) return showProblem(dialog, problem);
      if (ids.length) close({ name, ids });
    };
    return { submit };
  });
}

/**
 * The count, the OK button, and which members can still be ticked: one holding a role the team, or a member ticked,
 * holds already can't.
 * @param {HTMLElement} dialog
 * @param {TeamMemberSpec[]} lines
 * @param {string[]} ids
 */
function showPicked(dialog, lines, ids) {
  const count = dialog.querySelector('.pm-count');
  if (count) count.textContent = `${ids.length} selected`;
  /** @type {HTMLButtonElement} */ (dialog.querySelector(OK_BUTTON)).disabled = ids.length === 0;
  const blocked = new Set(addable(lines, teams.members, ids).filter(a => a.takenBy).map(a => a.member.id));
  for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (dialog.querySelectorAll('.pm-row input'))) box.disabled = blocked.has(box.value);
}

/** @param {HTMLElement} dialog @param {string} problem */
function showProblem(dialog, problem) {
  const error = /** @type {HTMLElement} */ (dialog.querySelector(DIALOG_ERROR));
  error.textContent = problem;
  error.hidden = false;
  /** @type {HTMLElement | null} */ (dialog.querySelector(NAME_FIELD))?.focus();
}

/**
 * Asks a team's new name; resolves with it, or null.
 * @param {{ id: string, name: string }} team
 * @returns {Promise<string | null>}
 */
export function askTeamName(team) {
  const html = `<h3>Rename team</h3>${nameHtml(team.name)}<p class="dialog-error" role="alert" hidden></p>
    <div class="dialog-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>${RENAME}</button></div>`;
  return modal(DIALOG_CLASS, html, (dialog, close) => ({
    submit: () => {
      const name = /** @type {HTMLInputElement} */ (dialog.querySelector(NAME_FIELD)).value.trim();
      const problem = nameProblem(name, namesBut(team.id));
      if (problem) showProblem(dialog, problem);
      else close(name);
    },
  }));
}
