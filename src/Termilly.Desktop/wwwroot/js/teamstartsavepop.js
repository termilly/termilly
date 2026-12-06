// @ts-check
// The popover Save goal opens on the start page (js/teamstart.js): it asks only for a name.

import { openPopover, closePopover, SIDE } from './popups.js';
import { escapeHtml } from './ui.js';
import { newId } from './store.js';
import { WINDOW_EDGE } from './menutab.js';
import { showToast, TOAST } from './toasts.js';
import { form, startFormOf } from './teamstartform.js';
import { savedGoalOf, defaultGoalName, writeSavedGoal, issueRefOf } from './teamstartsave.js';

/** The prefix of a saved goal's id. */
const ID_PREFIX = 'sg';
/** Said when a picked issue doesn't say which repository it is from: it would be saved without it. */
const NO_REPO = 'An issue does not say which repository it is from';
/** What a goal with no name says. */
const NAME_FIRST = 'Name the goal first';

/** The popover's inside, as the mockup draws it. @param {string} name */
const popHtml = name => `<div class="tm-save-head">Save this goal</div>
  <label class="tm-label">Name<input class="field" data-save-name value="${escapeHtml(name)}" spellcheck="false"></label>
  <p class="tm-save-what">Keeps the goal, the files, tasks and issues, the team, the branch and the check. Start it again from + or from Add.</p>
  <div class="tm-save-btns"><button class="btn" data-save="cancel">Cancel</button><button class="btn primary" data-save="save">Save</button></div>`;

/** The picked issues as owner/repo#number, each from the issue itself. */
function pickedIssueRefs() {
  return [...form.issues.values()].map(issue => {
    const ref = issueRefOf(issue);
    if (!ref) throw new Error(NO_REPO);
    return ref;
  });
}

/** The popovers whose goal is being written: a second press meanwhile would write it again, under another id. @type {WeakSet<HTMLElement>} */
const saving = new WeakSet();

/** @param {HTMLElement} el */
async function save(el) {
  if (saving.has(el)) return;
  saving.add(el);
  try {
    await saveGoal(el);
  } finally {
    saving.delete(el);
  }
}

/** @param {HTMLElement} el */
async function saveGoal(el) {
  const name = /** @type {HTMLInputElement} */ (el.querySelector('[data-save-name]')).value;
  if (!name.trim()) return showToast({ text: NAME_FIRST, state: TOAST.failed });
  const draft = form.draft;
  try {
    await form.checking; // a reopened goal's issues are still being checked: they are in the goal or out of it before it is saved
    if (draft !== form.draft) return closePopover(el);
    // The form as it is once the check is done: what is saved is what the page shows.
    const kept = startFormOf();
    await writeSavedGoal(savedGoalOf(kept, name, newId(ID_PREFIX), pickedIssueRefs()));
    closePopover(el);
    showToast({ text: `Saved “${name.trim()}”`, state: TOAST.done });
  } catch (e) {
    showToast({ text: `Not saved: ${/** @type {Error} */ (e).message}`, state: TOAST.failed });
  }
}

/**
 * Puts the popover's right edge under the button's, as drawn (a popover below a button starts at its left edge, which
 * would put this one past Start).
 * @param {HTMLElement} el
 * @param {HTMLElement} anchor
 */
function alignRight(el, anchor) {
  const left = anchor.getBoundingClientRect().right - el.offsetWidth;
  el.style.left = `${Math.round(Math.max(WINDOW_EDGE, left))}px`;
}

/**
 * Opens the Save goal popover under its button, as drawn.
 * @param {HTMLElement} anchor
 */
export function openSavePopover(anchor) {
  const el = document.createElement('div');
  el.className = 'popover tm-save-pop';
  el.innerHTML = popHtml(defaultGoalName(startFormOf().goal));
  el.addEventListener('click', e => {
    const act = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-save]'))?.dataset.save;
    if (act === 'cancel') closePopover(el);
    else if (act === 'save') void save(el);
  });
  // Enter saves from the name only: on a button it is that button's own click (Cancel must not save, Save must not save twice).
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target).closest('[data-save-name]')) void save(el); });
  openPopover(el, anchor, { dynamic: true, side: SIDE.below });
  alignRight(el, anchor);
  /** @type {HTMLInputElement | null} */ (el.querySelector('[data-save-name]'))?.select();
}
