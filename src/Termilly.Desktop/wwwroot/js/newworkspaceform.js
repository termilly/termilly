// @ts-check
// What New workspace asks and does, on its page (js/newworkspacepage.js) and in the dialog that moves a terminal to a
// new workspace (js/newworkspace.js): its name, its colour, where its folder comes from (js/newworkspacesource.js),
// how it shows its terminals (js/workspaceview.js), and making the workspace from them, with the layout a project's
// folder offers.

import { state, WORKSPACE_COLORS } from './store.js';
import { newSourceForm, wireSource, worktreeChoice, segHtml, wireSeg } from './newworkspacesource.js';
import { folderOf } from './newworkspaceclone.js';
import { createWorkspace, nameTaken, nameTakenMessage, freeName, MAX_WORKSPACE_NAME, START_WITH } from './workspaces.js';
import { WORKSPACE_VIEW, WORKSPACE_VIEW_LABEL } from './workspaceview.js';
import { moveTab } from './panes.js';
import { probeFolder, offerLayout, applyLayout } from './layouts.js';
import { field, find, targetOf } from './dom.js';
import { swatchesHtml } from './tagpicker.js';

/** What a workspace is for, under the title. */
export const NEW_WORKSPACE_SUB = 'Group the terminals for one project or task.';
/** The colours offered as swatches: the palette's last (grey) makes room for the colour picker. */
const SWATCH_COLORS = WORKSPACE_COLORS.slice(0, -1);

/** The switch for the workspace's view. */
const VIEW_ATTR = 'data-view-pick';

/**
 * What the form's choices hold: the colour picked, what the workspace starts with (START_WITH), its view (WORKSPACE_VIEW),
 * and where its folder comes from.
 * @typedef {{ color: string, startWith: string, view: string, source: import('./newworkspacesource.js').SourceForm }} NewWorkspaceForm
 */

/**
 * The choices a form starts with: the next colour of the palette.
 * @param {string} startWith START_WITH
 * @returns {NewWorkspaceForm}
 */
export const newForm = startWith => ({ color: WORKSPACE_COLORS[state.workspaces.length % WORKSPACE_COLORS.length], startWith, view: WORKSPACE_VIEW.tiles, source: newSourceForm() });

/** The name's row, and what is wrong with it. */
export const nameHtml = () => `
    <label class="dialog-field">Name
      <input class="field" name="name" placeholder="e.g. billing-service" maxlength="${MAX_WORKSPACE_NAME}" spellcheck="false" autofocus>
    </label>
    <p class="dialog-error" data-name-error hidden></p>`;

/** How the workspace shows its terminals; its own switch changes it later (js/viewswitch.js). */
export const viewHtml = () => `<div class="dialog-field">View${segHtml(WORKSPACE_VIEW_LABEL, WORKSPACE_VIEW.tiles, VIEW_ATTR)}</div>`;

/** @param {string} color */
export const colourHtml = color => `Colour
        ${swatchesHtml(color, SWATCH_COLORS)}`;

/**
 * Wires the name, the view, the colour and where the folder comes from.
 * @param {HTMLElement} root the dialog, or the page's form
 * @param {NewWorkspaceForm} form
 */
export function wireForm(root, form) {
  const nameInput = field(root, '[name=name]');
  nameInput.addEventListener('input', () => {
    find(root, '[data-name-error]').hidden = true;
    nameInput.classList.remove('invalid');
  });
  wireSeg(root, VIEW_ATTR, view => { form.view = view; });
  wireSwatches(root, form);
  wireSource(root, form.source);
}

/**
 * The palette's swatches and the colour picker after them, which shows the colour picked in it.
 * @param {HTMLElement} root
 * @param {NewWorkspaceForm} form
 */
function wireSwatches(root, form) {
  const swatches = find(root, '.swatches');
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

/** Whether the name can be used; one that is taken says so. @param {HTMLElement} root */
function nameIsFree(root) {
  const nameInput = field(root, '[name=name]');
  if (!nameInput.value.trim() || !nameTaken(nameInput.value)) return true;
  const nameError = find(root, '[data-name-error]');
  nameError.textContent = nameTakenMessage(nameInput.value);
  nameError.hidden = false;
  nameInput.classList.add('invalid');
  nameInput.select();
  return false;
}

/**
 * Makes the workspace the form describes. A repository is cloned first: one that can't be leaves the form open, saying
 * why. One left to run in the background still makes its workspace once it's done.
 * @param {HTMLElement} root
 * @param {NewWorkspaceForm} form
 * @param {{ made: (ws: Workspace) => void, tabToMove?: Tab }} then made: the form is still open, to be closed
 */
export async function submitForm(root, form, { made, tabToMove }) {
  if (form.source.cloning || !nameIsFree(root)) return;
  const cwd = await folderOf(root, form.source);
  if (cwd === null) return;
  const open = root.isConnected;
  const ws = create(root, form, cwd, tabToMove);
  if (open) made(ws);
}

/**
 * Creates the workspace, with the moved tab or what it starts with.
 * @param {HTMLElement} root
 * @param {NewWorkspaceForm} form
 * @param {string} cwd its folder: the one typed, or the one a repository was cloned into
 * @param {Tab} [tabToMove]
 */
function create(root, form, cwd, tabToMove) {
  const typed = field(root, '[name=name]').value;
  const ws = createWorkspace({
    // Free when the form checked it; a clone that ran in the background may find it taken by now.
    name: nameTaken(typed) ? freeName(typed) : typed,
    color: form.color,
    view: form.view,
    cwd,
    ...worktreeChoice(root, form.source),
    startWith: tabToMove ? START_WITH.empty : form.startWith,
    profile: /** @type {HTMLSelectElement | null} */ (root.querySelector('[name=profile]'))?.value,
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
