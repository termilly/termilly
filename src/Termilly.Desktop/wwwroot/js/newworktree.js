// @ts-check
// A terminal opened in a new worktree from the + menu, whatever its workspace says: the row's first worktree button (or
// Alt+Enter) starts it from the workspace's branch, the second (Alt+Shift+Enter, or Right) from a branch picked in a list
// (research/mockups/worktree-branch-buttons). An agent opens straight away on a placeholder branch its first
// prompt names; a shell has no prompt, so a card asks for its branch and the branch it starts from first. The worktree
// itself is made as the terminal opens (js/worktreeopen.js), and goes on close when nothing is in it.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, wsById, isRemoteProfile } from './store.js';
import { agentOfCommand } from './agentkinds.js';
import { newTab } from './panes.js';
import { repoOf } from './gitstatus.js';
import { modal, FORM_DIALOG } from './dialogs.js';
import { dropdown } from './popups.js';
import { escapeHtml } from './ui.js';
import { field, find, showError } from './dom.js';
import { worktreeOffered, placeholder, freePlaceholder } from './worksinrules.js';
import { CHECKED_OUT, SOURCE, startChoices } from './newworkspacerules.js';
import { openBranchList } from './branchlist.js';
import { closeAll } from './popups.js';

/** What the second worktree button says on hover. */
const PICK_TITLE = 'New worktree from a branch (Alt+Shift+Enter)';
const CHECKED_OUT_NAME = 'the branch checked out';
const NAME = Object.freeze({ branch: 'branch', base: 'base' });
const NO_BRANCH = 'Give the branch a name.';

/**
 * Whether a profile's terminal can open in a new worktree of a workspace.
 * @param {SessionProfile} profile
 * @param {string | undefined} wsId
 */
export function offersWorktree(profile, wsId) {
  const ws = wsById(wsId ?? state.activeId ?? '');
  return worktreeOffered({ inRepo: !!ws?.cwd && !!repoOf(ws.cwd), remote: isRemoteProfile(profile), workspaceElsewhere: !!(ws?.team || ws?.remote || ws?.tmux) });
}

/**
 * What the two worktree buttons say on hover: the first names the branch it starts from.
 * @param {string | undefined} wsId
 * @returns {{ here: string, pick: string }}
 */
export function worktreeTitles(wsId) {
  const ws = wsById(wsId ?? state.activeId ?? '');
  const from = ws?.worktreesFrom || (ws?.cwd && repoOf(ws.cwd)?.branch) || CHECKED_OUT_NAME;
  return { here: `New worktree from ${from} (Alt+Enter)`, pick: PICK_TITLE };
}

/**
 * Opens a profile's terminal in a new worktree: an agent at once, a shell once its branch is named.
 * @param {SessionProfile} profile
 * @param {string | undefined} wsId
 * @param {string} [base] the branch it starts from ('' the one checked out); the workspace's when left out
 */
export async function openInWorktree(profile, wsId, base) {
  if (agentOfCommand(profile.startCommand)) return void newTab({ profile: profile.id, wsId, worktree: base === undefined ? {} : { base } });
  const ws = wsById(wsId ?? state.activeId ?? '');
  if (!ws?.cwd) return;
  const asked = await askBranch(profile, ws, base ?? ws.worktreesFrom ?? CHECKED_OUT);
  if (asked) newTab({ profile: profile.id, wsId: ws.id, worktree: asked });
}

/**
 * Opens the branch list beside a + menu row; the branch picked opens the profile's terminal in a new worktree from it.
 * @param {SessionProfile} profile
 * @param {string | undefined} wsId
 * @param {HTMLElement} row
 * @param {() => void} onClose
 * @returns {HTMLElement | null} the list, or null where the workspace has no folder
 */
export function pickBranchFor(profile, wsId, row, onClose) {
  const ws = wsById(wsId ?? state.activeId ?? '');
  if (!ws?.cwd) return null;
  return openBranchList(row, {
    root: repoOf(ws.cwd)?.root || ws.cwd, picked: ws.worktreesFrom || CHECKED_OUT, onClose,
    onPick: base => { closeAll(); void openInWorktree(profile, ws.id, base); },
  });
}

/**
 * The first placeholder branch neither an open terminal's worktree nor the repository has, as the shell's suggested name.
 * @param {string[]} [branches] the repository's
 */
function suggestedBranch(branches = []) {
  const names = state.settings.agents.branchNames;
  return placeholder(names, freePlaceholder(names, [...branches, ...[...state.tabs.values()].map(t => t.worktree?.branch)]));
}

/**
 * Fills the Starts from list with the repository's branches, the one asked for picked (a remote one added at the top);
 * resolves with the branches.
 * @param {HTMLSelectElement} select
 * @param {Workspace} ws
 * @param {string} now the branch it starts from, '' for the one checked out
 * @returns {Promise<string[]>}
 */
async function fillBases(select, ws, now) {
  const found = await request(PAGE.repoFolder, { folder: ws.cwd });
  if (!found.ok || !found.isRepo) return [];
  const listed = now && !found.branches.includes(now) ? [now, ...found.branches] : found.branches;
  select.innerHTML = startChoices({ source: SOURCE.folder, current: found.current, branches: listed })
    .map(([value, label]) => `<option value="${escapeHtml(value)}"${value === now ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
  dropdown(select);
  return found.branches;
}

/**
 * The card's fields. Enter on Starts from opens its list, not the worktree.
 * @param {SessionProfile} profile
 * @param {string} base the branch Starts from shows until the list arrives
 */
const cardHtml = (profile, base) => `
    <h3>${escapeHtml(profile.name)} in a new worktree</h3>
    <p class="dialog-sub">A new branch in a folder of its own.</p>
    <label class="dialog-field">Branch
      <input class="field" name="${NAME.branch}" value="${escapeHtml(suggestedBranch())}" spellcheck="false" autofocus>
    </label>
    <label class="dialog-field" data-no-enter>Starts from
      <select class="field" name="${NAME.base}" aria-label="Starts from"><option value="${escapeHtml(base)}">${escapeHtml(base || 'The branch checked out')}</option></select>
    </label>
    <p class="dialog-error" data-error hidden></p>
    <div class="dialog-actions">
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn primary" data-ok>Open</button>
    </div>`;

/**
 * Asks a shell's branch and where it starts from; null when cancelled. A name the repository has already is refused
 * here, so the shell doesn't end up in the folder.
 * @param {SessionProfile} profile
 * @param {Workspace} ws
 * @param {string} base the branch Starts from picks, '' for the one checked out
 * @returns {Promise<{ branch: string, base: string | null } | null>}
 */
function askBranch(profile, ws, base) {
  return modal(FORM_DIALOG, cardHtml(profile, base), (dialog, close) => {
    const select = /** @type {HTMLSelectElement} */ (find(dialog, `[name=${NAME.base}]`));
    const input = field(dialog, `[name=${NAME.branch}]`);
    /** @type {string[]} */
    let branches = [];
    const suggested = input.value;
    dropdown(select);
    void fillBases(select, ws, base).then(found => {
      branches = found;
      // The suggestion moves past a branch the repository has, unless something else was typed meanwhile.
      if (input.value === suggested) input.value = suggestedBranch(found);
    });
    return {
      submit: () => {
        const branch = input.value.trim();
        const error = find(dialog, '[data-error]');
        if (!branch) return showError(error, NO_BRANCH);
        if (branches.includes(branch)) return showError(error, `${branch} is there already. Pick another name.`);
        close({ branch, base: select.value || null });
      },
    };
  });
}
