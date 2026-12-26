// @ts-check
// New workspace: its page over the terminals (js/newworkspacepage.js) or, from a tab's menu, a small dialog, as that
// tab moves into the workspace and there is nothing to start in it.

import { modal, FORM_DIALOG } from './dialogs.js';
import { sourceHtml, worktreeRowsHtml } from './newworkspacesource.js';
import { cloneHtml, stopClone, mayClose, wireClone } from './newworkspaceclone.js';
import { newForm, nameHtml, viewHtml, colourHtml, wireForm, submitForm, NEW_WORKSPACE_SUB } from './newworkspaceform.js';
import { showNewWorkspacePage } from './newworkspacepage.js';
import { CREATE_LABEL, NEW_WORKSPACE, SOURCE } from './newworkspacerules.js';
import { START_WITH } from './workspaces.js';

/** The dialog's markup. @param {string} color */
const dialogHtml = color => `
    <h3>${NEW_WORKSPACE}</h3>
    <p class="dialog-sub">${NEW_WORKSPACE_SUB}</p>
    ${nameHtml()}
    ${sourceHtml()}
    ${worktreeRowsHtml()}
    ${viewHtml()}
    ${cloneHtml()}
    <div class="dialog-actions nw-actions">
      <div class="dialog-field nw-colour">${colourHtml(color)}
      </div>
      <button class="btn" data-background data-no-enter hidden>Run in background</button>
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn primary" data-ok>${CREATE_LABEL[SOURCE.folder]}</button>
    </div>`;

/** New workspace, at the end of a list of workspaces (Minimal's list, the sidebar's sliders). */
export const newWorkspaceRow = () => ({ label: NEW_WORKSPACE, hint: 'Ctrl+Shift+N', action: () => openNewWorkspace() });

/**
 * Opens New workspace. With `moveTab`, the dialog for a workspace that starts with that tab instead.
 * @param {{ moveTab?: Tab }} [options]
 */
export function openNewWorkspace({ moveTab } = {}) {
  if (moveTab) openMoveDialog(moveTab);
  else showNewWorkspacePage();
}

/** @param {Tab} tabToMove */
function openMoveDialog(tabToMove) {
  const form = newForm(START_WITH.empty);
  /** @type {HTMLElement | null} */
  let shownDialog = null;
  const closed = modal(FORM_DIALOG, dialogHtml(form.color), (dialog, close) => {
    shownDialog = dialog;
    wireForm(dialog, form);
    wireClone(dialog, form.source, close);
    return { submit: () => submitForm(dialog, form, { made: close, tabToMove }) };
  }, { dismissable: () => !shownDialog || mayClose(shownDialog, form.source) });
  // Closed over a clone (Cancel, Stop): the clone ends with it, and leaves nothing; Run in background leaves it running.
  closed.then(() => stopClone(form.source));
}
