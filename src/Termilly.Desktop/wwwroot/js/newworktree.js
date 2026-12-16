// @ts-check
// A terminal opened in a new worktree from the + menu (research/mockups/worktree-new-terminal, B: the row's branch
// button, or Alt+Enter), whatever its workspace says. An agent opens straight away on a placeholder branch its first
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

/** What the row's button says on hover. */
export const IN_WORKTREE_TITLE = 'Open in a new worktree (Alt+Enter)';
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
 * Opens a profile's terminal in a new worktree: an agent at once, a shell once its branch is named.
 * @param {SessionProfile} profile
 * @param {string | undefined} wsId
 */
export async function openInWorktree(profile, wsId) {
  if (agentOfCommand(profile.startCommand)) return void newTab({ profile: profile.id, wsId, worktree: {} });
  const ws = wsById(wsId ?? state.activeId ?? '');
  if (!ws?.cwd) return;
  const asked = await askBranch(profile, ws);
  if (asked) newTab({ profile: profile.id, wsId: ws.id, worktree: asked });
}

/** The first placeholder branch no open terminal's worktree has, as the shell's suggested name. */
function suggestedBranch() {
  const names = state.settings.agents.branchNames;
  return placeholder(names, freePlaceholder(names, [...state.tabs.values()].map(t => t.worktree?.branch)));
}

/**
 * Fills the Starts from list with the repository's branches, the workspace's pick first.
 * @param {HTMLSelectElement} select
 * @param {Workspace} ws
 */
async function fillBases(select, ws) {
  const found = await request(PAGE.repoFolder, { folder: ws.cwd });
  if (!found.ok || !found.isRepo) return;
  const now = ws.worktreesFrom || CHECKED_OUT;
  select.innerHTML = startChoices({ source: SOURCE.folder, current: found.current, branches: found.branches })
    .map(([value, label]) => `<option value="${escapeHtml(value)}"${value === now ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
  dropdown(select);
}

/**
 * Asks a shell's branch and where it starts from; null when cancelled.
 * @param {SessionProfile} profile
 * @param {Workspace} ws
 * @returns {Promise<{ branch: string, base: string | null } | null>}
 */
function askBranch(profile, ws) {
  return modal(FORM_DIALOG, `
    <h3>${escapeHtml(profile.name)} in a new worktree</h3>
    <p class="dialog-sub">A new branch in a folder of its own.</p>
    <label class="dialog-field">Branch
      <input class="field" name="${NAME.branch}" value="${escapeHtml(suggestedBranch())}" spellcheck="false" autofocus>
    </label>
    <label class="dialog-field">Starts from
      <select class="field" name="${NAME.base}" aria-label="Starts from"><option value="${escapeHtml(ws.worktreesFrom || CHECKED_OUT)}">${escapeHtml(ws.worktreesFrom || 'The branch checked out')}</option></select>
    </label>
    <p class="dialog-error" data-error hidden></p>
    <div class="dialog-actions">
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn primary" data-ok>Open</button>
    </div>`, (dialog, close) => {
    const select = /** @type {HTMLSelectElement} */ (find(dialog, `[name=${NAME.base}]`));
    dropdown(select);
    void fillBases(select, ws);
    return {
      submit: () => {
        const branch = field(dialog, `[name=${NAME.branch}]`).value.trim();
        if (!branch) return showError(find(dialog, '[data-error]'), NO_BRANCH);
        close({ branch, base: select.value || null });
      },
    };
  });
}
