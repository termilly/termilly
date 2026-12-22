// @ts-check
// Renaming a workspace where its name is in the sidebar: the name becomes a field, in the full list and with one
// workspace at a time (js/sidebarslider.js) alike.

import { renameWorkspace, nameTakenMessage, MAX_WORKSPACE_NAME } from './workspaces.js';
import { RENAME_INPUT_CLASS } from './rename.js';
import { showError } from './dom.js';

/** What holds a workspace's name: its row in the list, the slider's name, its heading over the matches of Show only. */
const NAME_HOLDERS = ['.ws-row', '.sl-picker', '.sa-ws'];
/** The rows a "name taken" message goes under. */
const NAME_ROWS = '.ws-row, .sl-bar, .sa-ws';

/**
 * A workspace's name as the sidebar shows it now, if it does.
 * @param {HTMLElement} list @param {string} id
 */
export const workspaceNameIn = (list, id) => /** @type {HTMLElement | null} */ (
  list.querySelector(NAME_HOLDERS.map(holder => `${holder}[data-ws="${CSS.escape(id)}"] .ws-name`).join(', ')));

/**
 * The field itself, and what keeps its clicks and keys from the button it's in.
 * @param {Workspace} ws
 */
function nameField(ws) {
  const input = document.createElement('input');
  input.className = RENAME_INPUT_CLASS;
  input.value = ws.name;
  input.maxLength = MAX_WORKSPACE_NAME;
  input.spellcheck = false;
  input.addEventListener('click', e => e.stopPropagation());
  // Space would press the button around it.
  input.addEventListener('keyup', e => { if (e.key === ' ') e.preventDefault(); });
  return input;
}

/**
 * @param {HTMLElement} name the name shown (workspaceNameIn)
 * @param {Workspace} ws
 * @param {() => void} redraw draws the sidebar again once the name is kept or given up
 */
export function editWorkspaceName(name, ws, redraw) {
  const input = nameField(ws);
  name.replaceWith(input);
  input.focus();
  input.select();
  const error = document.createElement('div');
  error.className = 'rename-error';
  error.hidden = true;
  input.closest(NAME_ROWS)?.after(error);
  let done = false;
  const finish = (/** @type {boolean} */ commit) => {
    if (done) return;
    if (commit && !renameWorkspace(ws, input.value)) {
      // Taken: keep editing on Enter so the name can be changed (a click away gives up instead).
      showError(error, nameTakenMessage(input.value));
      input.classList.add('invalid');
      input.select();
      return false;
    }
    done = true;
    input.remove(); // the list may be drawn again now
    redraw();
    return true;
  };
  input.addEventListener('input', () => {
    error.hidden = true;
    input.classList.remove('invalid');
  });
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault(); // the key ends here, as a terminal's rename does (rename.js)
    finish(e.key === 'Enter');
  });
  input.addEventListener('blur', () => {
    if (finish(true) === false) finish(false);
  });
}
