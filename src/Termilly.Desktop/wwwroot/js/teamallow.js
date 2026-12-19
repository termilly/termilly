// @ts-check
// A team run's "Allow everything" on the page (the host keeps the flag, TeamEngine.SetAllowEverything): the switch on
// the run bar beside Auto accept, the open lock beside the run's name in the sidebar, and "Allow all from now on" on a
// member's permission prompt. The first turn-on in a run asks once; a run started with it on, or turned on before,
// doesn't ask again. js/alloweverything.js makes the members' terminals follow the flag.

import { escapeHtml } from './ui.js';
import { on, EVENTS } from './store.js';
import { confirmDialog } from './dialogs.js';
import { TEAM_ACTION, TEAM_ROLE } from './constants.js';
import { teams, runById, runIsOver, teamAction } from './teamstate.js';
import { ALLOW_LOCK_HTML, waitsOnPermission } from './allowallbutton.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */

/** The switch's words, and the confirm's button. */
export const ALLOW_EVERYTHING_LABEL = 'Allow everything';
const SWITCH_TIP = 'Members run every command without asking';

/** The question asked on the first turn-on in a run, as approved. */
export const ALLOW_EVERYTHING_QUESTION = Object.freeze({
  title: 'Allow everything for the rest of this run?',
  body: 'Members run every command without asking. Still waiting for you: members\' questions, accepting tasks (when Auto accept is off) and the end of the run. Deny rules in agent settings still hold.',
  confirm: ALLOW_EVERYTHING_LABEL,
});

/** The runs whose Allow everything you already agreed to: on the start page, or once asked here. @type {Set<string>} */
const agreed = new Set();

/** A run seen with it on was agreed to (it started that way, or was turned on): turning it on again doesn't ask. */
function rememberAgreed() {
  for (const run of teams.runs) if (run.allowEverything) agreed.add(run.id);
}

on(EVENTS.teams, rememberAgreed);

/** Whether the run can still have it turned on or off: the host refuses a run that's over. @param {TeamRun} run */
export const canAllowEverything = run => !runIsOver(run);

/**
 * The run bar's switch; a click sends the other one (js/teamrun.js asks first where it must).
 * @param {TeamRun} run
 */
export const allowEverythingHtml = run => (canAllowEverything(run)
  ? `<button class="tm-check-line tm-bar-auto tm-bar-allow" title="${SWITCH_TIP}" role="switch" aria-checked="${!!run.allowEverything}" data-tm="${run.allowEverything ? TEAM_ACTION.noAllowEverything : TEAM_ACTION.allowEverything}"><span class="switch"><span></span></span><span class="tm-auto-label">${escapeHtml(ALLOW_EVERYTHING_LABEL)}</span></button>`
  : '');

/** The open lock beside the run's name in the sidebar while it allows everything. @param {TeamRun} run */
export const runLockHtml = run => (run.allowEverything && canAllowEverything(run) ? ALLOW_LOCK_HTML : '');

/**
 * Turns the run's Allow everything on or off. On asks once per run, unless it's asked not to (the phone, where no
 * dialog reaches the user, and whose button says what it does); Cancel changes nothing. True when it was sent.
 * @param {TeamRun} run
 * @param {boolean} wanted
 * @param {{ ask?: boolean }} [how]
 * @returns {Promise<boolean>}
 */
export async function setRunAllowEverything(run, wanted, { ask = true } = {}) {
  if (!wanted) {
    await teamAction(run.id, TEAM_ACTION.noAllowEverything);
    return true;
  }
  if (ask && !agreed.has(run.id) && !await confirmDialog(ALLOW_EVERYTHING_QUESTION)) return false;
  agreed.add(run.id);
  await teamAction(run.id, TEAM_ACTION.allowEverything);
  return true;
}

/**
 * Whether a member's permission prompt gets "Allow all from now on": its run is on and doesn't allow everything yet,
 * and it isn't the Reviewer, who stays read-only whatever the run allows.
 * @param {Tab} tab
 */
export function memberOffersAllowAll(tab) {
  const run = tab.team ? runById(tab.team.run) : null;
  if (!run || run.allowEverything || !canAllowEverything(run) || !waitsOnPermission(tab.agent)) return false;
  const member = run.members.find(m => m.id === tab.team?.member);
  return !!member && member.role !== TEAM_ROLE.reviewer;
}

/**
 * "Allow all from now on" on a member's prompt: the whole run allows everything, which answers its prompts now.
 * @param {Tab} tab
 * @param {{ ask?: boolean }} [how]
 * @returns {Promise<boolean>}
 */
export function allowRunFromMember(tab, how) {
  const run = tab.team ? runById(tab.team.run) : null;
  return run && memberOffersAllowAll(tab) ? setRunAllowEverything(run, true, how) : Promise.resolve(false);
}
