// @ts-check
// Implement's card, under a task's Implement button: which agent does the work, which agents review it (offered only when more
// than one agent is installed), for how many rounds at most, and whether it runs in a new terminal or silently. It opens with
// the list's own plan, or the one for every list. A team clicked is picked (clicked again, let go). Start runs the picked
// team, or else what the card shows; with "Use for this list from now on" ticked,
// that is also kept as the list's plan, which the card opens with next time (ticked again with another choice, it's replaced).

import { openPopover, closePopover, placeAgain } from './popups.js';
import { escapeHtml, ICONS } from './ui.js';
import { isPicture } from './todofilenames.js';
import { RUN_NAMES } from './todoplan.js';
import { planRowsHtml, planClicked } from './planrows.js';

/** @typedef {import('./todoplan.js').ImplementPlan} ImplementPlan */

/** What a control on the card does. */
const CARD = Object.freeze({ run: 'run', keep: 'keep', start: 'start', team: 'team', manageTeams: 'manageTeams' });
/**
 * What the card is opened with.
 * @typedef {object} CardOptions
 * @property {string} title the task's text, or its step's
 * @property {ImplementPlan} plan the plan it opens with
 * @property {readonly string[]} agents the agents that can do the work
 * @property {readonly string[]} reviewers the agents that can review (empty: nobody is offered)
 * @property {boolean} keep whether "Use for this list from now on" starts ticked
 * @property {string} [where] where it runs, when that isn't this computer: an SSH host's name
 * @property {readonly string[]} [files] the names of the files attached to the task
 * @property {(plan: ImplementPlan, keep: boolean) => void} start
 * @property {readonly { id: string, name: string }[]} [teams] agent teams that can take it instead (js/teamtodo.js)
 * @property {(team: string) => void} [team] starts a team run on it
 * @property {() => void} [manageTeams] opens where teams are made and changed
 * @property {string | null} [picked] the team picked to take it, shown pressed
 */

/**
 * The "Or a team" row: the teams that can take the task, and Manage teams. It shows before any team is made too, so teams
 * can be found from here; a step, which no team takes, gets none.
 * @param {Pick<CardOptions, 'teams' | 'team' | 'manageTeams' | 'picked'>} options
 */
export function teamRowHtml(options) {
  const teams = options.teams ?? [];
  if (!options.team || !(teams.length || options.manageTeams)) return '';
  const buttons = teams.map(t => {
    const on = t.id === options.picked;
    return `<button type="button" class="btn small${on ? ' on' : ''}" data-card="${CARD.team}" data-team="${escapeHtml(t.id)}" aria-pressed="${on}">${escapeHtml(t.name)}</button>`;
  }).join('');
  const manage = options.manageTeams ? `<button type="button" class="link-btn" data-card="${CARD.manageTeams}">Manage teams</button>` : '';
  // A line sets the teams apart from the plan above; the label sits on their first row when they wrap.
  return `<div class="tc-row top tc-team-row"><span class="tc-label">Or a team</span><div class="tc-teams">${buttons}${manage}</div></div>`;
}

/**
 * The team picked after one is clicked: that one, or none when it was already picked.
 * @param {string | null} picked @param {string} clicked
 */
export const pickTeam = (picked, clicked) => (picked === clicked ? null : clicked);

/**
 * What Start does: the picked team takes the task, or else the plan runs (and is kept as the list's when ticked).
 * @param {Pick<CardOptions, 'start' | 'team'>} options @param {ImplementPlan} plan @param {boolean} keep
 * @param {string | null} picked
 */
export function startPicked(options, plan, keep, picked) {
  if (picked) options.team?.(picked);
  else options.start(plan, keep);
}

/**
 * The files that go with the task; on a server they can't, as they're on this computer.
 * @param {Pick<CardOptions, 'files' | 'where'>} options
 */
export function filesRowHtml({ files = [], where }) {
  if (!files.length) return '';
  const says = where ? 'Stay on this computer' : `${files.length} ${files.length === 1 ? 'goes' : 'go'} with it`;
  return `<div class="tc-row top"><span class="tc-label">Files</span><div class="tc-files"><span>${says}</span>${files.map(name => `<small title="${escapeHtml(name)}">${isPicture(name) ? ICONS.picture : ICONS.file}<span>${escapeHtml(name)}</span></small>`).join('')}</div></div>`;
}

/**
 * The card's inside, for a plan.
 * @param {CardOptions} options
 * @param {ImplementPlan} plan
 * @param {boolean} keep
 * @param {string | null} picked
 */
function cardHtml(options, plan, keep, picked) {
  return `<div class="tc-head"><b>Implement${options.where ? ` on ${escapeHtml(options.where)}` : ''}</b><span>${escapeHtml(options.title)}</span></div>
    ${planRowsHtml(plan, options)}
    <div class="tc-row"><span class="tc-label">Run</span><div><span class="seg">${RUN_NAMES.map(([run, label]) => `<button type="button" data-card="${CARD.run}" data-run="${run}" class="${plan.run === run ? 'on' : ''}" aria-pressed="${plan.run === run}">${label}</button>`).join('')}</span></div></div>
    ${filesRowHtml(options)}
    ${teamRowHtml({ ...options, picked })}
    <div class="tc-foot"><label class="tc-keep" title="Start then also keeps this as the list’s plan: the card opens with it next time. Without it, only this run uses it."><input type="checkbox" data-card="${CARD.keep}"${keep ? ' checked' : ''}${picked ? ' disabled' : ''}> Use for this list from now on</label>
      <button type="button" class="btn small primary" data-card="${CARD.start}">Start</button></div>`;
}

/**
 * Opens Implement's card at a task's Implement button.
 * @param {HTMLElement} at
 * @param {CardOptions} options
 */
export function openImplementCard(at, options) {
  const card = at.ownerDocument.createElement('div');
  card.className = 'popover td-card';
  card.hidden = true;
  let plan = options.plan;
  let { keep } = options;
  /** @type {string | null} */
  let pickedTeam = null;
  /** @param {string} [focus] the control the keyboard stays on */
  const draw = focus => {
    card.innerHTML = cardHtml(options, plan, keep, pickedTeam);
    placeAgain(card); // it opens empty, so only now is it known whether it fits under the button
    const at = focus ? `[data-card="${focus}"]:not(:disabled), [data-plan="${focus}"]:not(:disabled)` : `[data-card="${CARD.start}"]`;
    /** @type {HTMLElement | null} */ (card.querySelector(at) ?? card.querySelector(`[data-card="${CARD.start}"]`))?.focus();
  };
  card.addEventListener('click', e => {
    const picked = planClicked(e, plan, options, (next, control) => {
      plan = next;
      draw(control);
    }, { nested: true });
    const control = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-card]'));
    const what = control?.dataset.card;
    if (picked || !control || !what) return;
    if (what === CARD.keep) keep = /** @type {HTMLInputElement} */ (control).checked;
    else if (what === CARD.run) {
      plan = { ...plan, run: control.dataset.run ?? plan.run };
      draw(what);
    } else if (what === CARD.start) {
      closePopover(card);
      startPicked(options, plan, keep, pickedTeam);
    } else if (what === CARD.team && control.dataset.team) {
      const clicked = control.dataset.team;
      pickedTeam = pickTeam(pickedTeam, clicked);
      draw();
      // The keyboard stays on the team, so a second Space lets it go rather than starting it.
      /** @type {HTMLElement | null} */ (card.querySelector(`[data-team="${CSS.escape(clicked)}"]`))?.focus();
    } else if (what === CARD.manageTeams) {
      closePopover(card);
      options.manageTeams?.();
    }
  });
  openPopover(card, at, { dynamic: true, refocus: () => at.focus() });
  draw();
}
