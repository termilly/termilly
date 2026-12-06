// @ts-check
// From a GitHub issue to work: Add to To do makes a task linked to the issue (its #number chip, the issue's text in
// its details), and Implement does that and starts the To do list's plan on it, in its own worktree on a new branch
// (bugfix/72-remote-render-fix, from the branch picked) or in the repository as it is. The task then goes the usual
// way: In progress while the agent works, Review when it's done.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state, activeWs } from './store.js';
import { escapeHtml, ICONS } from './ui.js';
import { modal, FORM_DIALOG } from './dialogs.js';
import { find, field, showError } from './dom.js';
import { toastHere, TOAST } from './toasts.js';
import { addTasks, updateTask, findTask, findIssueTask, workspaceList, openTodo } from './todo.js';
import { implement, implementPlaceIn, implementing, cantImplement, planOf, ALREADY_IMPLEMENTING } from './todoactions.js';
import { planHow } from './todoplan.js';
import { agentKind } from './agentkinds.js';
import { markWorktree } from './worktree.js';
import { issueBranch, issueDetails } from './githubtext.js';
import { dropdown } from './popups.js';
import { teamChoices, implementWithTeam } from './teamtodo.js';
import { TEAM_ICON } from './teamviews.js';

/** @typedef {import('./github.js').Issue} Issue */
/** @typedef {import('./github.js').IssueContext} IssueContext */
/** @typedef {import('./todoplan.js').ImplementPlan} ImplementPlan */

/** How much of an issue's text goes into its task's details (the agent can read the rest on GitHub). */
const DETAILS_MOST = 4000;
/** The Implement dialog's fields (their names). */
const FIELD = Object.freeze({ branch: 'branch', base: 'base', worktree: 'worktree', who: 'who' });
/** The worktree's branch fields, hidden unless it's made in one; the switch that says so. */
const BRANCH_FIELDS = '.gh-branch-fields';
const WORKTREE_ROW = '.ii-worktree';
/** What a team picked says instead: it makes its own. */
const TEAM_NOTE = '.ii-team-note';
/** "Who does it": the To do list's plan, else an agent team by its id (js/teamtodo.js). */
const LIST_PLAN = '';

/** @param {string} path */
const folderKey = path => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/**
 * Whether a folder is the repository's, or inside it (not a sibling that only starts the same: app-other for app).
 * @param {string} folder
 * @param {string} root
 */
const inRepository = (folder, root) => folderKey(folder) === folderKey(root) || folderKey(folder).startsWith(`${folderKey(root)}/`);

/**
 * The To do list an issue's task goes in: the workspace whose folder is in the repository, else the one in front.
 * @param {string} root
 */
export const listFor = root => workspaceList(workspaceFor(root));

/**
 * The workspace a repository's issues belong to: the one whose folder is in the repository, else the one in front.
 * @param {string} root
 */
export function workspaceFor(root) {
  return state.workspaces.find(w => w.cwd && inRepository(w.cwd, root)) ?? activeWs() ?? state.workspaces[0];
}

/**
 * Add to To do: a task for the issue, linked to it, at the top of the repository's workspace's list; the task it
 * already is, when there's one.
 * @param {Issue} issue
 * @param {IssueContext} ctx
 */
export function addIssueTask(issue, ctx) {
  const linked = findIssueTask(ctx.repo, issue.number);
  if (linked) return linked;
  const ref = listFor(ctx.root);
  const [id] = addTasks(ref, [{ text: `#${issue.number} ${issue.title}`, details: issueDetails(issue, DETAILS_MOST) }]);
  updateTask(ref, id, { issue: { repo: ctx.repo, number: issue.number, url: issue.url } });
  const found = /** @type {NonNullable<ReturnType<typeof findTask>>} */ (findTask(id));
  toastHere({ text: `#${issue.number} is in To do`, state: TOAST.done, action: { label: 'Show', run: () => openTodo(ref) } });
  return found;
}

/** How many characters fit on Who does it's button: a team's name and its members in words. */
const WHO_ROOM = 52;
/** The worktree switch's words. */
const IN_WORKTREE = 'In its own worktree, on a new branch';

/**
 * The Implement dialog's inside. Who does it: the list's plan's agent, then each team; From starts with the branch the
 * repository is on and gets the others once git lists them (fillBases).
 * @param {Issue} issue
 * @param {IssueContext} ctx
 * @param {ImplementPlan} plan the list's plan
 */
function implementHtml(issue, ctx, plan) {
  return `<h3>Implement #${issue.number}</h3>
    <p class="dialog-sub">${escapeHtml(issue.title)}</p>
    <label class="dialog-field">Who does it<select class="field" name="${FIELD.who}" aria-label="Who does it"><option value="${LIST_PLAN}">${escapeHtml(agentKind(plan.by).name)}</option>${teamChoices().map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('')}</select></label>
    <label class="ii-worktree"><span>${IN_WORKTREE}</span><button type="button" class="switch" role="switch" aria-checked="true" name="${FIELD.worktree}" data-no-enter aria-label="${IN_WORKTREE}"><span></span></button></label>
    <p class="dialog-sub ii-team-note" hidden>The team makes its own branch and worktree.</p>
    <div class="gh-branch-fields">
      <label class="dialog-field">Branch<input class="field" name="${FIELD.branch}" value="${escapeHtml(issueBranch(issue))}" spellcheck="false"></label>
      <label class="dialog-field">From<select class="field" name="${FIELD.base}" aria-label="From"><option>${escapeHtml(ctx.branch ?? ctx.defaultBranch ?? '')}</option></select></label>
    </div>
    <p class="dialog-error" data-error hidden></p>
    <div class="dialog-actions"><button class="btn" data-cancel data-no-enter>Cancel</button><button class="btn primary" data-ok>Start</button></div>`;
}

/**
 * How Who does it shows each choice: the list's plan with its agent's terminal and how it runs; a team with its members,
 * all of them on hover.
 * @param {ImplementPlan} plan
 * @returns {(option: HTMLOptionElement) => import('./popups.js').OptionLook}
 */
function whoLook(plan) {
  const choices = new Map(teamChoices(WHO_ROOM).map(t => [t.id, t]));
  return option => {
    const team = choices.get(option.value);
    return team ? { icon: TEAM_ICON, detail: team.members.short, listDetail: team.members.all, title: team.members.all } : { icon: ICONS.terminal, detail: planHow(plan) };
  };
}

/**
 * From: the repository's local branches, the one it's on first, then as git sorted them (newest first); the branch shown
 * stays picked. When git can't list them, From keeps the one branch it has.
 * @param {HTMLElement} dialog
 * @param {IssueContext} ctx
 */
async function fillBases(dialog, ctx) {
  const m = await request(PAGE.gitviewBranches, { root: ctx.root });
  const select = /** @type {HTMLSelectElement} */ (find(dialog, `[name=${FIELD.base}]`));
  if (m.error || !Array.isArray(m.data) || !dialog.isConnected) return;
  const picked = select.value;
  /** @type {import('./gitsearch.js').Branch[]} */
  const local = m.data.filter((/** @type {import('./gitsearch.js').Branch} */ b) => !b.remote);
  const names = [...new Set([picked, ...local.filter(b => b.current).map(b => b.name), ...local.map(b => b.name)].filter(Boolean))];
  select.innerHTML = names.map(n => `<option${n === picked ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('');
  dropdown(select);
}

/**
 * Makes the worktree the dialog asks for; its folder, or null with the host's reason shown.
 * @param {HTMLElement} dialog
 * @param {IssueContext} ctx
 */
async function makeWorktree(dialog, ctx) {
  const m = await request(PAGE.worktreeCreate, {
    folder: ctx.root, branch: field(dialog, `[name=${FIELD.branch}]`).value.trim(), base: field(dialog, `[name=${FIELD.base}]`).value.trim() || undefined,
  });
  if (m.ok) return m;
  showError(find(dialog, '[data-error]'), m.message);
  return null;
}

/**
 * The dialog's choices brought to life: the worktree switch shows and hides Branch and From; a team picked hides the
 * worktree choice (a team makes its own branches and worktrees) and says so; From gets the repository's branches.
 * @param {HTMLElement} dialog
 * @param {IssueContext} ctx
 * @param {ImplementPlan} plan
 */
function wireChoices(dialog, ctx, plan) {
  const worktreeSwitch = find(dialog, `[name=${FIELD.worktree}]`);
  let worktreeOn = true;
  const inWorktree = () => worktreeOn;
  worktreeSwitch.addEventListener('click', () => {
    worktreeOn = !worktreeOn;
    worktreeSwitch.setAttribute('aria-checked', String(worktreeOn));
    find(dialog, BRANCH_FIELDS).hidden = !worktreeOn;
  });
  const who = /** @type {HTMLSelectElement} */ (find(dialog, `[name=${FIELD.who}]`));
  dropdown(who, whoLook(plan));
  who.addEventListener('change', () => {
    const team = who.value !== LIST_PLAN;
    find(dialog, WORKTREE_ROW).hidden = team;
    find(dialog, TEAM_NOTE).hidden = !team;
    find(dialog, BRANCH_FIELDS).hidden = team || !worktreeOn;
  });
  dropdown(/** @type {HTMLSelectElement} */ (find(dialog, `[name=${FIELD.base}]`)));
  void fillBases(dialog, ctx);
  return { who, inWorktree };
}

/**
 * Implement from an issue: asks where (a worktree on a new branch, or the repository as it is), then the To do list's
 * plan starts on the issue's task. True when it started.
 * @param {Issue} issue
 * @param {IssueContext} ctx
 */
export function openImplementIssue(issue, ctx) {
  // The plan shown is the list the task would go in; a task linked already keeps its own list (and that list's plan).
  const shownPlan = planOf(findIssueTask(ctx.repo, issue.number)?.ref ?? listFor(ctx.root));
  return modal(FORM_DIALOG, implementHtml(issue, ctx, shownPlan), (dialog, close) => {
    const ok = /** @type {HTMLButtonElement} */ (find(dialog, '[data-ok]'));
    const error = find(dialog, '[data-error]');
    const { who, inWorktree } = wireChoices(dialog, ctx, shownPlan);
    const submit = async () => {
      if (ok.disabled) return;
      if (who.value !== LIST_PLAN) {
        const { ref, task } = addIssueTask(issue, ctx);
        implementWithTeam({ team: who.value, task, owner: ref.id, folder: ctx.root });
        return close(true);
      }
      if (!implementPlaceIn(listFor(ctx.root), ctx.root)) return showError(error, cantImplement(listFor(ctx.root)));
      ok.disabled = true;
      const worktree = inWorktree() ? await makeWorktree(dialog, ctx) : null;
      // Cancelled while the worktree was being made: nothing starts, and the folder made is said.
      if (!dialog.isConnected) return worktreeLeft(worktree);
      if (inWorktree() && !worktree) {
        ok.disabled = false;
        return;
      }
      const started = startOn(issue, ctx, worktree);
      if (started) return close(true);
      // It couldn't start after all (the list's place changed, or an agent took the task meanwhile).
      const why = started === null ? cantImplement(listFor(ctx.root)) : ALREADY_IMPLEMENTING;
      showError(error, worktree ? `${why}. The worktree ${worktree.path} was made: git worktree remove takes it away.` : why);
      ok.disabled = false;
    };
    return { submit };
  });
}

/**
 * The issue's task (made now, or the one it already is), and its list's plan started on it, in the worktree when
 * there's one. True when it started; false when an agent is on the task already; null when it can't run there.
 * @param {Issue} issue
 * @param {IssueContext} ctx
 * @param {import('./protocol.js').Host_worktreeReply_0 | null} worktree
 */
function startOn(issue, ctx, worktree) {
  const { ref, task } = addIssueTask(issue, ctx);
  // In the repository (or its new worktree): the list's own folder, if it has one, doesn't matter here.
  const place = implementPlaceIn(ref, worktree?.path ?? ctx.root);
  if (!place) return null;
  if (implementing(task)) return false;
  const { started, tab } = implement(ref, task, undefined, planOf(ref), place);
  if (tab && worktree) markWorktree(tab, worktree);
  return started || null;
}

/**
 * Says where a worktree made for a cancelled Implement is, so it can be removed.
 * @param {import('./protocol.js').Host_worktreeReply_0 | null} worktree
 */
function worktreeLeft(worktree) {
  if (worktree) toastHere({ text: `Cancelled. The worktree ${worktree.path} was already made: git worktree remove takes it away.`, state: TOAST.failed, stay: true });
}
