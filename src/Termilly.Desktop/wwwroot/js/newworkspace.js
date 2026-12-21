// @ts-check
// The New workspace dialog: a folder or a repository to clone (js/newworkspacesource.js), a name, a colour, the
// layout a project's folder offers and, from a tab's menu, that tab to move into it.

import { state, WORKSPACE_COLORS, defaultProfile } from './store.js';
import { modal, FORM_DIALOG } from './dialogs.js';
import { newSourceForm, sourceHtml, worktreeRowsHtml, wireSource, worktreeChoice } from './newworkspacesource.js';
import { folderOf, stopClone, mayClose, wireClone } from './newworkspaceclone.js';
import { CREATE_LABEL, SOURCE } from './newworkspacerules.js';
import { profileOptionsHtml } from './ui.js';
import { createWorkspace, nameTaken, nameTakenMessage, freeName, MAX_WORKSPACE_NAME } from './workspaces.js';
import { moveTab } from './panes.js';
import { probeFolder, offerLayout, applyLayout } from './layouts.js';
import { field, find, targetOf } from './dom.js';
import { swatchesHtml } from './tagpicker.js';

/** The colours offered as swatches: the palette's last (grey) makes room for the colour picker. */
const SWATCH_COLORS = WORKSPACE_COLORS.slice(0, -1);

/** What a new workspace starts with. */
const START = Object.freeze({ tab: 'tab', empty: 'empty' });

/**
 * What the dialog's choices hold: the colour picked, what the workspace starts with (START), and where its folder
 * comes from.
 * @typedef {{ color: string, startWith: string, source: import('./newworkspacesource.js').SourceForm }} NewWorkspaceForm
 */

/**
 * The dialog's markup; "Start with" only when no tab is being moved into the workspace.
 * @param {string} color
 * @param {boolean} askStart
 */
function newWorkspaceHtml(color, askStart) {
  return `
    <h3>New workspace</h3>
    <p class="dialog-sub">Group the terminals for one project or task.</p>
    <label class="dialog-field">Name
      <input class="field" name="name" placeholder="e.g. billing-service" maxlength="${MAX_WORKSPACE_NAME}" spellcheck="false" autofocus>
    </label>
    <p class="dialog-error" data-name-error hidden></p>
    ${sourceHtml()}
    ${worktreeRowsHtml()}
    ${askStart ? `
    <div class="dialog-field">Start with
      <span class="field-row">
        <span class="seg" data-start>
          <button data-value="${START.empty}" data-no-enter>Nothing</button>
          <button class="on" data-value="${START.tab}" data-no-enter>A terminal</button>
        </span>
        <select class="field" name="profile" aria-label="Shell">${profileOptionsHtml(defaultProfile())}</select>
      </span>
    </div>` : ''}
    <div class="dialog-actions nw-actions">
      <div class="dialog-field nw-colour">Colour
        ${swatchesHtml(color, SWATCH_COLORS)}
      </div>
      <button class="btn" data-background data-no-enter hidden>Run in background</button>
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn primary" data-ok>${CREATE_LABEL[SOURCE.folder]}</button>
    </div>`;
}

/** New workspace, at the end of a list of workspaces (Minimal's list, the sidebar's sliders). */
export const newWorkspaceRow = () => ({ label: 'New workspace', hint: 'Ctrl+Shift+N', action: () => openNewWorkspace() });

/**
 * The New workspace dialog. With `moveTab`, the new workspace starts with that tab instead.
 * @param {{ moveTab?: Tab }} [options]
 */
export function openNewWorkspace({ moveTab: tabToMove } = {}) {
  const color = WORKSPACE_COLORS[state.workspaces.length % WORKSPACE_COLORS.length];
  /** @type {NewWorkspaceForm} */
  const form = { color, startWith: START.tab, source: newSourceForm() };
  /** @type {HTMLElement | null} */
  let shownDialog = null;
  const closed = modal(FORM_DIALOG, newWorkspaceHtml(color, !tabToMove), (dialog, close) => {
    shownDialog = dialog;
    wireChoices(dialog, form);
    wireClone(dialog, form.source, close);
    const nameInput = field(dialog, '[name=name]');
    const nameError = find(dialog, '[data-name-error]');
    nameInput.addEventListener('input', () => {
      nameError.hidden = true;
      nameInput.classList.remove('invalid');
    });

    const submit = async () => {
      if (form.source.cloning) return;
      if (nameInput.value.trim() && nameTaken(nameInput.value)) {
        nameError.textContent = nameTakenMessage(nameInput.value);
        nameError.hidden = false;
        nameInput.classList.add('invalid');
        nameInput.select();
        return;
      }
      // A repository is cloned first: one that can't be leaves the dialog open, saying why. One left to run in the
      // background still makes its workspace once it's done.
      const cwd = await folderOf(dialog, form.source);
      if (cwd === null) return;
      if (dialog.isConnected) close(create(dialog, form, cwd, tabToMove));
      else create(dialog, form, cwd, tabToMove);
    };
    return { submit };
  }, { dismissable: () => !shownDialog || mayClose(shownDialog, form.source) });
  // Closed over a clone (Cancel, Stop): the clone ends with it, and leaves nothing; Run in background leaves it running.
  closed.then(() => stopClone(form.source));
  return closed;
}

/**
 * The colour swatches, "Start with" and where the folder comes from.
 * @param {HTMLElement} dialog
 * @param {NewWorkspaceForm} form
 */
function wireChoices(dialog, form) {
  wireSwatches(dialog, form);
  dialog.querySelector('[data-start]')?.addEventListener('click', e => {
    const option = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-value]'));
    if (!option) return;
    form.startWith = /** @type {string} */ (option.dataset.value);
    for (const o of dialog.querySelectorAll('[data-start] [data-value]')) o.classList.toggle('on', o === option);
    /** @type {HTMLSelectElement} */ (dialog.querySelector('[name=profile]')).disabled = form.startWith !== START.tab;
  });
  wireSource(dialog, form.source);
}

/**
 * The palette's swatches and the colour picker after them, which shows the colour picked in it.
 * @param {HTMLElement} dialog
 * @param {NewWorkspaceForm} form
 */
function wireSwatches(dialog, form) {
  const swatches = find(dialog, '.swatches');
  const custom = find(swatches, '.swatch.custom');
  const pick = (/** @type {Element} */ picked, /** @type {string} */ color) => {
    form.color = color;
    for (const s of swatches.querySelectorAll('.swatch')) s.classList.toggle('on', s === picked);
  };
  swatches.addEventListener('click', e => {
    const swatch = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-color]'));
    if (!swatch) return;
    custom.style.removeProperty('background');
    pick(swatch, /** @type {string} */ (swatch.dataset.color));
  });
  swatches.addEventListener('input', e => {
    const color = /** @type {HTMLInputElement} */ (e.target).value;
    custom.style.background = color;
    pick(custom, color);
  });
}

/**
 * Creates the workspace the dialog describes, with the moved tab or what it starts with.
 * @param {HTMLElement} dialog
 * @param {NewWorkspaceForm} form
 * @param {string} cwd its folder: the one typed, or the one a repository was cloned into
 * @param {Tab} [tabToMove]
 */
function create(dialog, form, cwd, tabToMove) {
  const typed = field(dialog, '[name=name]').value;
  const ws = createWorkspace({
    // Free when the dialog checked it; a clone that ran in the background may find it taken by now.
    name: nameTaken(typed) ? freeName(typed) : typed,
    color: form.color,
    cwd,
    ...worktreeChoice(dialog, form.source),
    startWith: tabToMove ? START.empty : form.startWith,
    profile: /** @type {HTMLSelectElement | null} */ (dialog.querySelector('[name=profile]'))?.value,
  });
  // The tab to move may have closed while a clone ran in the background.
  if (tabToMove && state.tabs.get(tabToMove.id) === tabToMove) moveTab(tabToMove, ws.id);
  // A project folder with its own .termilly.yml: offer its terminals instead of the one just opened.
  else if (ws.cwd) offerProjectLayout(ws);
  return ws;
}

/**
 * Only for a workspace with a folder (create() checks).
 * @param {Workspace} ws
 */
async function offerProjectLayout(ws) {
  const found = await probeFolder(ws.cwd);
  if (found && await offerLayout(found)) applyLayout({ ...found.layout, cwd: found.layout.cwd ?? /** @type {string} */ (ws.cwd) }, { into: ws, warnings: found.warnings });
}
