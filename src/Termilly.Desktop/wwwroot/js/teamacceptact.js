// @ts-check
// What you do with a task that waits to be accepted, or was accepted by itself (js/teamaccept.js shows it): its changes
// in the Git window, and Send back with what should change. Accept, Undo and the Auto accept switch are the host's.

import { TEAM_ACTION } from './constants.js';
import { emit, EVENTS } from './store.js';
import { showToast, TOAST } from './toasts.js';
import { teamAction } from './teamstate.js';
import { ACCEPT_ACT } from './teamaccept.js';

/** @typedef {import('./teamstate.js').TeamRun} TeamRun */

/** The asks whose Send back field is open. @type {Set<string>} */
const writing = new Set();
/** @param {string} item */
export const isWritingBack = item => writing.has(item);

/**
 * A task's changes in the Git window: its merge once accepted, else everything on its branch.
 * @param {TeamRun} run
 * @param {number} number
 */
export function viewChanges(run, number) {
  const t = run.tasks.find(x => x.number === number);
  const hash = t?.merge?.commit ?? t?.commit;
  if (!t || !hash) return;
  const branch = t.merge || !t.work ? {} : { since: t.work.from, title: `#${t.number} ${t.title}` };
  emit(EVENTS.openGit, { folder: run.landingFolder, commit: { hash, ...branch } });
}

/**
 * A click on a task's card or line that the page handles; true when it was one.
 * @param {TeamRun} run
 * @param {HTMLElement} button
 * @param {string} what
 * @param {{ draftOf: (key: string) => string, dropDraft: (key: string) => void, redraw: () => void }} page
 */
export function clickAccept(run, button, what, { draftOf, dropDraft, redraw }) {
  const item = button.dataset.item ?? '';
  const task = Number(button.dataset.task);
  // The card is drawn again as its field opens: the field is looked for in the page, not in the old card.
  const main = button.closest('.tm-asks');
  const focusField = () => /** @type {HTMLInputElement | null | undefined} */ (main?.querySelector(`[data-tm-text="${item}"]`))?.focus();
  if (what === ACCEPT_ACT.changes) {
    viewChanges(run, task);
    return true;
  }
  if (what === ACCEPT_ACT.writeBack) {
    if (!writing.delete(item)) writing.add(item);
    redraw();
    focusField();
    return true;
  }
  if (what !== TEAM_ACTION.sendBack) return false;
  const text = draftOf(item).trim();
  if (!text) {
    focusField();
    return true;
  }
  teamAction(run.id, what, { task, text }).then(() => {
    writing.delete(item);
    dropDraft(item);
  }).catch((/** @type {Error} */ e) => showToast({ text: e.message, state: TOAST.failed }));
  return true;
}
