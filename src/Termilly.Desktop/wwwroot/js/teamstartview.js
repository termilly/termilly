// @ts-check
// The start page of a team run as markup (js/teamstart.js draws it and answers its clicks): the run's name, the goal with
// what's picked over it, what can be added to it, the teams, where it works, and Start. Laid out as the empty workspace's
// page is (css/emptyworkspace.css).

import { escapeHtml, ICONS } from './ui.js';
import { findTask } from './todo.js';
import { teams } from './teamstate.js';
import { iconHtml, TEAM_ICON } from './teamviews.js';
import { ADD_KIND, fileChipHtml, teamLineHtml } from './teamstartadd.js';
import { form, START_SOURCE } from './teamstartform.js';

/** The start form's fields, by their data-tm-field. */
export const FIELD = Object.freeze({ folder: 'folder', branch: 'branch', check: 'check', show: 'show', allowEverything: 'allowEverything', search: 'search', caption: 'caption' });
/** What a click on the start page asks for, by its data-tm-start. */
export const ACT = Object.freeze({ start: 'start', unpick: 'unpick', add: 'add', team: 'team', manageTeams: 'manageTeams', save: 'save', cancel: 'cancel' });
/** The goal's box, which has no data-tm-field. */
export const GOAL_BOX = 'tm-goal-box';
/** The chips that add to the goal: a menu or a pick list hangs from one of them. */
export const ADD_CHIPS = '.tm-adds';
/** The Allow everything switch's tooltip: what it does, and what still waits for you. */
const ALLOW_EVERYTHING_HINT = 'Members run every command without asking. You still approve the plan and the end.';

/** What can be added to the goal, besides words. @type {readonly { kind: string, label: string, icon: string }[]} */
const ADDS = Object.freeze([
  { kind: ADD_KIND.file, label: 'Markdown file', icon: ICONS.markdown },
  { kind: ADD_KIND.todo, label: 'To do task', icon: ICONS.todo },
  { kind: ADD_KIND.issues, label: 'GitHub issue', icon: ICONS.git },
  { kind: ADD_KIND.saved, label: 'Saved goal', icon: ICONS.star },
]);

/** What's picked, as chips over the goal: a click takes one out. */
export function pickedHtml() {
  const chip = (/** @type {string} */ kind, /** @type {string} */ id, /** @type {string} */ text) =>
    `<button class="tm-goal-chip" data-tm-start="${ACT.unpick}" data-kind="${kind}" data-id="${escapeHtml(id)}" title="Take it out">${iconHtml(kind === START_SOURCE.todo ? ICONS.todoSmall : ICONS.git)}<span>${escapeHtml(text)}</span>${iconHtml(ICONS.close)}</button>`;
  const tasks = [...form.picked].map(id => findTask(id)?.task).filter(t => !!t).map(t => chip(START_SOURCE.todo, /** @type {TodoTask} */ (t).id, /** @type {TodoTask} */ (t).text));
  const issues = [...form.issues.values()].map(i => chip(START_SOURCE.issues, String(i.number), `#${i.number} ${i.title}`));
  const files = form.files.map(path => fileChipHtml(path, form.folder, form.lines.get(path)));
  return `${files.join('')}${tasks.join('')}${issues.join('')}`;
}

/** Who is in the picked team, under the teams. */
export const membersHtml = () => teamLineHtml(teams.list.find(t => t.id === form.team));

/** The page's bar for a new run: only its close cross, as the run's name is typed on the page. */
export const startTopHtml = () => `<div class="tm-bar-row tm-start-top"><span class="files-tools tm-head-tools"><button class="pane-btn" data-tm-start="${ACT.cancel}" title="Cancel" aria-label="Cancel">${ICONS.closeWindow}</button></span></div>`;

/** A chip on the page. @param {string} attrs @param {string} icon @param {string} label @param {string} [cls] */
const chipHtml = (attrs, icon, label, cls = '') => `<button class="ew-chip${cls}" ${attrs}><span class="ew-glyph">${icon}</span>${escapeHtml(label)}</button>`;

/** @param {string} label @param {string} [id] */
const capHtml = (label, id = '') => `<p class="ew-cap"${id ? ` id="${id}"` : ''}>${label}</p>`;

/** The teams, the picked one on, then Manage teams. */
function teamsHtml() {
  const chips = teams.list.map(t => {
    const on = t.id === form.team;
    return chipHtml(`data-tm-start="${ACT.team}" data-id="${escapeHtml(t.id)}" aria-pressed="${on}"`, TEAM_ICON, t.name, on ? ' ew-default' : '');
  });
  return `<div class="ew-chips tm-teams" role="group" aria-label="Team">${chips.join('')}${chipHtml(`data-tm-start="${ACT.manageTeams}"`, ICONS.settings, 'Manage teams', ' tm-quiet-chip')}</div>`;
}

/** Where it works, a field that is as wide as what it holds. @param {string} field @param {string} icon @param {string} value @param {string} hint @param {string} title */
const fieldHtml = (field, icon, value, hint, title) => `<label class="ew-from tm-from" title="${title}">${iconHtml(icon)}<input data-tm-field="${field}" value="${escapeHtml(value)}" placeholder="${hint}" spellcheck="false" aria-label="${title}"></label>`;

/** @param {string} field @param {boolean} on @param {string} label @param {string} [title] */
const switchHtml = (field, on, label, title = '') => `<button class="ew-link ew-switch" role="switch" aria-checked="${on}" data-tm-field="${field}"${title ? ` title="${title}"` : ''}><span class="switch"><span></span></span>${label}</button>`;

/**
 * The whole page.
 * @param {Workspace} ws where the run is started
 */
export function startPageHtml(ws) {
  const picked = form.picked.size + form.issues.size + form.files.length;
  return `<div class="tm-start ew-page"><div class="ew-body">
    <input class="ew-title tm-caption" data-tm-field="${FIELD.caption}" value="${escapeHtml(form.caption)}" placeholder="New team run" aria-label="Run name" title="What the run is called in the sidebar" spellcheck="false">
    <p class="ew-sub">In ${escapeHtml(ws.name)}. Nothing changes before you approve the plan.</p>
    ${form.note ? `<div class="tm-note">${escapeHtml(form.note)}</div>` : ''}
    ${capHtml('Goal', 'tm-goal-cap')}
    <div class="tm-composer"><div class="tm-goal-chips">${pickedHtml()}</div><textarea class="${GOAL_BOX}" rows="3" aria-labelledby="tm-goal-cap" placeholder="${picked ? 'Add anything the team should know' : 'The goal, and how to tell it’s done'}">${escapeHtml(form.goal)}</textarea></div>
    ${capHtml('Add to the goal')}
    <div class="ew-chips ${ADD_CHIPS.slice(1)}">${ADDS.map(a => chipHtml(`data-tm-start="${ACT.add}" data-kind="${a.kind}"`, a.icon, a.label)).join('')}</div>
    ${capHtml('Team')}${teamsHtml()}<div class="tm-team-line-slot">${membersHtml()}</div>
    <div class="ew-foot tm-where">${fieldHtml(FIELD.folder, ICONS.folder, form.folder, 'Folder', 'Folder')}${fieldHtml(FIELD.branch, ICONS.git, form.branch, 'Its current branch', 'From branch')}${fieldHtml(FIELD.check, ICONS.tick, form.check, 'No check', 'Check before accepting')}</div>
    <div class="tm-start-switches">${switchHtml(FIELD.show, form.show, 'Show the members’ terminals from the start')}${switchHtml(FIELD.allowEverything, form.allowEverything, 'Allow everything', ALLOW_EVERYTHING_HINT)}</div>
    <div class="tm-start-acts"><button class="ew-link tm-save-button" data-tm-start="${ACT.save}" title="Save as a goal to start again later">${ICONS.star}Save goal</button><span class="ew-gap"></span><button class="btn tm-cancel-button" data-tm-start="${ACT.cancel}">Cancel</button><button class="btn primary tm-start-button" data-tm-start="${ACT.start}">Start</button></div></div></div>`;
}
