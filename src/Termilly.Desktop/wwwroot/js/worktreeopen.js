// @ts-check
// A worktree as an agent's terminal opens (rules: js/worksinrules.js): in a workspace whose agents each work in a
// worktree of their own, a new agent terminal gets one before its shell starts there, from the branch the workspace
// names. Its repository's set-up command runs first; one that fails is noted, and the agent starts all the same (the
// chat's card with its choices needs an agent running). The branch has a placeholder's name
// ("agent/task-1") until the first prompt names it. A worktree that can't be made leaves the agent in the folder,
// with a note. One closed with nothing in it is removed again (js/worktreeclose.js).

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { state, wsById, isRemoteProfile, persist, emit, on, EVENTS } from './store.js';
import { agentOfCommand, agentKind } from './agentkinds.js';
import { showToast } from './toasts.js';
import { markWorktree } from './worktree.js';
import { setupCommand } from './worktreesetup.js';
import { HOOK_EVENT } from './constants.js';
import { MOST_TRIES, MOST_PLACEHOLDERS, REOPENED_IN, placedAtOpen, reopenedIn, placeholder, freePlaceholder, branchOf, numbered, atLimit } from './worksinrules.js';
import { sameFolder } from './worktreeplacerules.js';

/** @typedef {import('./worksinrules.js').SavedWorktree} SavedWorktree */
/** @typedef {import('./worksinrules.js').ReopenedAgent} ReopenedAgent */

/** What git and the host say of a branch or folder that's there already: the next name is tried. */
const TAKEN = /already exists/i;
/** How the terminal itself says what goes on before its shell starts, where no chat shows it: dimmed. */
const dim = (/** @type {string} */ text) => `\x1b[2m${text}\x1b[0m\r\n`;

/** The branches of the worktrees open terminals work in. */
const branchesInUse = () => [...state.tabs.values()].map(t => t.worktree?.branch);

/**
 * Makes a worktree with the first placeholder branch that's free.
 * @param {string} folder the workspace's
 * @param {string | null | undefined} base the branch it starts from
 */
async function makePlaceholder(folder, base) {
  const names = state.settings.agents.branchNames;
  let n = freePlaceholder(names, branchesInUse());
  let made = await request(PAGE.worktreeCreate, { folder, branch: placeholder(names, n), base: base || null });
  for (let tries = 1; !made.ok && TAKEN.test(made.message) && tries < MOST_PLACEHOLDERS; tries++) {
    n = freePlaceholder(names, branchesInUse(), n + 1);
    made = await request(PAGE.worktreeCreate, { folder, branch: placeholder(names, n), base: base || null });
  }
  return made;
}

/** The worktrees whose set-up command runs, by terminal: one closed meanwhile ends its command. @type {Map<Tab, string>} */
const settingUp = new Map();

on(EVENTS.tabClosed, closed => {
  const path = settingUp.get(/** @type {Tab} */ (closed));
  if (path) send(PAGE.worktreeSetupStop, { path });
});

/**
 * Runs the repository's set-up command in a new worktree, with a line in the terminal that says so. One that fails
 * is noted: the agent starts all the same.
 * @param {Tab} tab
 * @param {{ repo: string, path: string, branch: string }} made
 * @param {string} agent the agent that will start
 * @returns {Promise<boolean>} false when the terminal was closed meanwhile
 */
async function setUpAtOpen(tab, made, agent) {
  const command = setupCommand(made.repo);
  if (!command) return true;
  tab.view?.term?.write(dim(`Setting up the worktree: ${command}`));
  settingUp.set(tab, made.path);
  const answer = await request(PAGE.worktreeSetup, { path: made.path, command }).finally(() => settingUp.delete(tab));
  if (!state.tabs.has(tab.id)) return false;
  if (!answer.ok || answer.exitCode !== 0) showToast({ text: `The set-up command failed. ${agentKind(agent).short} starts anyway.` }, tab.view?.el.ownerDocument ?? document);
  return true;
}

/**
 * Gives a terminal that opens its worktree: resolves once its shell may start, in the worktree or (when none could
 * be made) in the workspace's folder.
 * @param {Tab} tab
 * @param {Workspace} ws
 * @param {string} agent
 */
async function place(tab, ws, agent) {
  const doc = () => tab.view?.el.ownerDocument ?? document;
  // Picked in New workspace before its folder was a repository: its agents work in the folder until it is one.
  const folder = await request(PAGE.repoFolder, { folder: ws.cwd });
  if (folder.ok && !folder.isRepo) return;
  const inUse = new Set([...state.tabs.values()].map(t => t.worktree?.path).filter(Boolean)).size;
  if (atLimit(inUse, state.settings.agents.worktreeLimit)) {
    return void showToast({ text: `${inUse} worktrees are in use, the most Settings allow. This agent works in the folder.` }, doc());
  }
  const made = await makePlaceholder(/** @type {string} */ (ws.cwd), ws.worktreesFrom);
  if (!made.ok) return void showToast({ text: `The worktree couldn’t be made: ${made.message.replace(/\.$/, '')}. This agent works in the folder.` }, doc());
  tab.startCwd = made.path;
  markWorktree(tab, made);
  Object.assign(/** @type {NonNullable<Tab['worktree']>} */ (tab.worktree), { unnamed: true, ...(ws.worktreesFrom ? { base: ws.worktreesFrom } : {}) });
  persist();
  if (state.tabs.has(tab.id) && await setUpAtOpen(tab, made, agent)) return;
  // Closed while it was made or set up (js/worktreeclose.js saw none yet, or one its command still wrote in): with
  // nothing in it, it goes now. What can't go (the command left changes) stays in the Git window's list.
  await request(PAGE.worktreeRemove, { repo: made.repo, path: made.path, branch: made.branch, deleteBranch: true, force: false });
}

/**
 * Whether a closed terminal's worktree is still there: removed when it was closed with nothing in it, or since.
 * @param {SavedWorktree} wt
 */
async function stillThere(wt) {
  const listed = await request(PAGE.gitviewWorktrees, { root: wt.repo });
  /** @type {{ path: string }[]} */
  const worktrees = Array.isArray(listed.data) ? listed.data : [];
  return worktrees.some(w => sameFolder(w.path, wt.path));
}

/**
 * Where a reopened agent's session resumes (js/snapshot.js resumeWhenReopened said its old folder).
 * @param {Tab} tab
 * @param {string} folder
 */
function resumeIn(tab, folder) {
  tab.lastCwd = folder;
  if (tab.start) tab.start.resumeFolder = folder;
}

/**
 * A reopened agent goes where its workspace's agents work: back to its worktree while that's there, else into a new
 * one or the workspace's folder.
 * @param {Tab} tab
 * @param {Workspace} ws
 * @param {ReopenedAgent} reopened
 */
async function placeReopened(tab, ws, { agent, worktree }) {
  const worktreeThere = !!worktree && await stillThere(worktree);
  const where = reopenedIn({ workspace: ws.agentsWorkIn, hadWorktree: !!worktree, worktreeThere });
  if (where === REOPENED_IN.itsWorktree && worktree) {
    markWorktree(tab, worktree);
    if (worktree.base) Object.assign(/** @type {NonNullable<Tab['worktree']>} */ (tab.worktree), { base: worktree.base });
    resumeIn(tab, worktree.path);
  } else if (where === REOPENED_IN.newWorktree) {
    await place(tab, ws, agent);
    // One that couldn't be made said the agent works in the folder.
    resumeIn(tab, tab.worktree?.path ?? /** @type {string} */ (ws.cwd));
  } else if (where === REOPENED_IN.workspaceFolder) resumeIn(tab, /** @type {string} */ (ws.cwd));
}

// A new terminal, before its shell starts.
on(EVENTS.placing, placed => {
  const { tab, plain, reopened } = /** @type {{ tab: Tab, plain: boolean, reopened: ReopenedAgent | null }} */ (placed);
  const ws = wsById(tab.wsId);
  const profile = state.profiles.find(p => p.id === tab.profile);
  const agent = agentOfCommand(profile?.startCommand);
  if (!ws?.cwd || ws.team || ws.remote || ws.tmux) return;
  if (reopened && !isRemoteProfile(profile)) {
    // After its set-up (resumeWhenReopened) has said where it was: what's decided here comes after.
    tab.placing = Promise.resolve().then(() => placeReopened(tab, ws, reopened)).catch(() => {}).finally(() => { tab.placing = null; });
    return;
  }
  if (!placedAtOpen({ workspace: ws.agentsWorkIn, agent, remote: isRemoteProfile(profile), plain })) return;
  // Whatever goes wrong, its shell starts: in the folder then.
  tab.placing = place(tab, ws, /** @type {string} */ (agent)).catch(() => {}).finally(() => { tab.placing = null; });
});

/**
 * An agent's report (main.js): the first prompt names the branch of a worktree made as the terminal opened.
 * @param {Tab} tab
 * @param {{ event?: string, prompt?: string | null }} m
 */
export async function nameWorktree(tab, m) {
  const wt = tab.worktree;
  if (m.event !== HOOK_EVENT.userPromptSubmit || !m.prompt || !wt?.unnamed) return;
  delete wt.unnamed;
  persist();
  const wanted = branchOf(m.prompt, state.settings.agents.branchNames);
  let named = await request(PAGE.worktreeRename, { repo: wt.repo, branch: wt.branch, to: wanted });
  for (let n = 2; !named.ok && TAKEN.test(named.message) && n <= MOST_TRIES; n++) {
    named = await request(PAGE.worktreeRename, { repo: wt.repo, branch: wt.branch, to: numbered(wanted, n) });
  }
  // A name git wouldn't take leaves the placeholder's: the work is as safe under it.
  if (!named.ok || tab.worktree !== wt) return;
  wt.branch = named.name;
  persist();
  emit(EVENTS.tab, tab);
  emit(EVENTS.gitChanged);
}
