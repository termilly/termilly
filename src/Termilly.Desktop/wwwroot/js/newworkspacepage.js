// @ts-check
// New workspace as a page (research/mockups/new-workspace-page C): the form where the terminals are, its labels at the
// left, in the empty workspace's own look (css/emptyworkspace.css). The sidebar has a row for it. Going to a workspace
// leaves the page with what was typed kept for coming back; Escape or Cancel ends it. A clone goes on while the user
// is elsewhere.

import { state, emit, defaultProfile, newWorkspaceInFront, EVENTS } from './store.js';
import { setFront, takeAway, restoreFocus } from './panes.js';
import { addPanel, canFocus } from './panelplaces.js';
import { anyOpen, closeAll } from './popups.js';
import { dropdowns } from './dialogs.js';
import { sourceHtml, worktreeRowsHtml } from './newworkspacesource.js';
import { cloneHtml, stopClone, mayClose, wireClone } from './newworkspaceclone.js';
import { newForm, nameHtml, colourHtml, wireForm, submitForm, NEW_WORKSPACE_SUB } from './newworkspaceform.js';
import { CREATE_LABEL, NEW_WORKSPACE, SOURCE } from './newworkspacerules.js';
import { START_WITH } from './workspaces.js';
import { focusMainWindow, hereDoc } from './windows.js';
import { profileOptionsHtml } from './ui.js';
import { byId, field, find, targetOf, WORKSPACE_ID } from './dom.js';

/** The page's row in the sidebar. */
const ROW_ATTR = 'data-new-workspace';
/** Where Enter makes the workspace: the fields to type in. On a button or a dropdown it presses that. */
const TYPED_IN = 'input:not([type=color])';

const page = document.createElement('section');
page.className = 'nw-page';
page.hidden = true;
byId(WORKSPACE_ID).append(page);

/**
 * The workspace being set up: its form's element, its choices, whether anything was typed or picked (else leaving the
 * page ends it), and the control used last.
 * @type {{ root: HTMLElement, form: import('./newworkspaceform.js').NewWorkspaceForm, touched: boolean, last: Element | null } | null}
 */
let draft = null;

/** What the workspace starts with: nothing, or a terminal of a shell. */
const startHtml = () => `
    <div class="dialog-field">Start with
      <span class="field-row">
        <span class="seg" data-start>
          <button data-value="${START_WITH.empty}">Nothing</button>
          <button class="on" data-value="${START_WITH.tab}">A terminal</button>
        </span>
        <select class="field" name="profile" aria-label="Shell">${profileOptionsHtml(defaultProfile())}</select>
      </span>
    </div>`;

/** The form (exported for the tests). @param {string} color */
export const formHtml = color => `<div class="ew-body">
    <h3 class="ew-title">${NEW_WORKSPACE}</h3><div class="ew-sub">${NEW_WORKSPACE_SUB}</div>
    ${nameHtml()}
    ${sourceHtml('From')}
    ${worktreeRowsHtml()}
    ${startHtml()}
    <div class="dialog-field">${colourHtml(color)}</div>
    ${cloneHtml()}
    <div class="ew-foot nw-foot"><span class="ew-gap"></span>
      <button class="btn" data-background hidden>Run in background</button>
      <button class="btn" data-cancel>Cancel</button>
      <button class="btn primary" data-ok>${CREATE_LABEL[SOURCE.folder]}</button>
    </div></div>`;

/** @param {HTMLElement} root @param {import('./newworkspaceform.js').NewWorkspaceForm} form */
function wireStart(root, form) {
  find(root, '[data-start]').addEventListener('click', e => {
    const option = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-value]'));
    if (!option) return;
    form.startWith = /** @type {string} */ (option.dataset.value);
    for (const o of root.querySelectorAll('[data-start] [data-value]')) o.classList.toggle('on', o === option);
    const shell = /** @type {HTMLSelectElement} */ (find(root, '[name=profile]'));
    shell.disabled = form.startWith !== START_WITH.tab;
    // The button the app's own menu opens from stands in for the select (js/popups.js dropdown).
    /** @type {HTMLButtonElement} */ (shell.nextElementSibling).disabled = shell.disabled;
  });
}

/** A new form on the page. */
function begin() {
  const form = newForm(START_WITH.tab);
  const root = document.createElement('div');
  root.className = 'ew-page';
  root.innerHTML = formHtml(form.color);
  page.replaceChildren(root);
  const mine = { root, form, touched: false, last: null };
  draft = mine;
  wireForm(root, form);
  wireStart(root, form);
  dropdowns(root);
  // Before Cancel's own click: while a clone runs, it asks first.
  wireClone(root, form.source, cancel);
  find(root, '[data-cancel]').addEventListener('click', cancel);
  find(root, '[data-ok]').addEventListener('click', submit);
  for (const event of ['input', 'change']) root.addEventListener(event, () => { mine.touched = true; });
  root.addEventListener('click', e => { mine.touched ||= !!targetOf(e).closest('button'); });
}

/** The workspace is made; the page ends once it's there. */
function submit() {
  if (!draft) return;
  const { root, form } = draft;
  void submitForm(root, form, { made: () => end(root) });
  // A clone's progress makes the form longer: its buttons stay in sight in a low window.
  if (form.source.cloning) find(root, '.nw-foot').scrollIntoView({ block: 'nearest' });
}

/** What the page shows changed: the sidebar's row and the workspace's name in the bars follow. */
function tell() {
  state.newWorkspace = draft ? { front: !page.hidden } : null;
  emit(EVENTS.newWorkspacePage);
}

/** Out of sight, the workspace behind it showing again. */
function hide() {
  if (page.hidden) return;
  page.hidden = true;
  takeAway(IN_FRONT);
}

/** The user goes elsewhere: what was typed is kept, and a form nobody touched isn't. */
function leave() {
  hide();
  if (draft && !draft.touched) end(draft.root);
  else tell();
}

/** Ends a form, if it's still the page's. A clone it runs ends with it, unless it went into the background. @param {HTMLElement} root */
function end(root) {
  if (draft?.root !== root) return;
  stopClone(draft.form.source);
  draft = null;
  hide();
  root.remove();
  tell();
}

/** Back to the workspace the user was in, with nothing made. */
function cancel() {
  if (draft) end(draft.root);
  restoreFocus();
}

/** The keys to the control used last, else to the name. */
function focusForm() {
  if (!draft) return;
  const { root, last } = draft;
  /** @type {HTMLElement} */ (last && root.contains(last) && canFocus(last) ? last : field(root, '[name=name]')).focus();
}

/** The page as what's in front of the active workspace (js/panes.js setFront). */
const IN_FRONT = { focus: focusForm, leave };

/** Shows the page: with the workspace being set up, else a new one. */
export function showNewWorkspacePage() {
  closeAll();
  if (hereDoc() !== document) focusMainWindow();
  if (!draft) begin();
  page.hidden = false;
  setFront(IN_FRONT);
  tell();
  focusForm();
}

/** The page's row after the sidebar's workspaces, while a workspace is being set up. */
export const newWorkspaceDraftHtml = () => (state.newWorkspace
  ? `<div class="ws-item"><button class="ws-row nw-row${newWorkspaceInFront() ? ' active' : ''}" ${ROW_ATTR}><span class="ws-chev"></span><span class="ws-name">${NEW_WORKSPACE}</span></button></div>`
  : '');

/** A click on the page's row in the sidebar shows the page; true when it was one. @param {MouseEvent} e */
export function onNewWorkspaceDraftClick(e) {
  if (!targetOf(e).closest(`[${ROW_ATTR}]`)) return false;
  showNewWorkspacePage();
  return true;
}

addPanel({ el: page, focusFirst: focusForm });
page.addEventListener('focusin', e => { if (draft) draft.last = targetOf(e); });
// Not on the page itself: with nothing focused (Create goes out of sight under a clone) the keys go to the body.
document.addEventListener('keydown', e => {
  const target = targetOf(e);
  // A menu open over the page takes its own keys.
  if (!draft || page.hidden || anyOpen() || !(target === document.body || page.contains(target))) return;
  if (e.key === 'Escape') {
    if (mayClose(draft.root, draft.form.source)) cancel();
  } else if (e.key === 'Enter' && (e.ctrlKey || target.matches(TYPED_IN))) submit();
  else return;
  e.preventDefault();
  e.stopPropagation();
});
