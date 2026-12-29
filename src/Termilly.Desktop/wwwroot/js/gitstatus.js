// @ts-check
// Project status: the git branch each terminal works on, whether it has uncommitted changes and ↑N/↓N against its
// upstream (GitStatus.cs, or reported by a server's shell over ssh), for its status bar (statusbar.js); and the ports
// its processes listen on (:3000) on its row in the sidebar, which open in the browser. Looked up only for the
// workspaces open in the sidebar and the one shown, at most every few seconds, and refreshed when a command ends, the
// window gets focus or the workspace changes; never in a loop while Termilly is in the background.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, on, tabsOf, activityChanged, emit, isRemote, isSsh, wsById, EVENTS } from './store.js';
import { debounce, SECOND_MS } from './util.js';
import { remoteGit } from './remotehost.js';
import { toolsOf } from './workspacetoolrules.js';

/**
 * A repository's state, as GitStatus.cs (or a server's shell, remotehost.js) reports it.
 * @typedef {{ root: string, branch?: string | null, detached?: boolean, upstream?: string | null, ahead?: number,
 *   behind?: number, changed?: number, untracked?: number, newFolders?: number, conflicted?: number, lastCommit?: string | null, remote?: boolean, worktree?: boolean, pending?: boolean }} RepoState
 * changed: all its uncommitted files, of them untracked, newFolders (untracked, one each) and conflicted (not counted on a server); worktree: its folder is a linked worktree of another repository; pending: only its branch is known yet, git is still counting.
 */

/**
 * Repository states by folder (as asked), and the ports each terminal listens on.
 * @type {Map<string, RepoState | null>}
 */
const byFolder = new Map();
/** @type {Map<string, number[]>} */
const portsByTab = new Map();

const gitOn = () => state.settings.interface.gitStatus !== false;
const portsOn = () => state.settings.terminal.ports !== false;

/**
 * A folder git is looked at for: not on a network share (slow) and not an SSH terminal's remote path.
 * @param {string | null | undefined} folder
 * @returns {folder is string}
 */
const lookable = folder => !!folder && !/^\\\\/.test(folder) && !/^\/\/[^/]/.test(folder);

/** The folders of the terminals shown (open workspaces, and the active one), except those on a server. */
function folders() {
  const list = [];
  for (const ws of state.workspaces) {
    if (lookable(ws.cwd)) list.push(ws.cwd); // for the workspace menu's Git
    for (const { folder } of toolsOf(ws)) if (lookable(folder)) list.push(folder); // a worktree's Git there
    if (ws.collapsed && ws.id !== state.activeId) continue;
    for (const tab of tabsOf(ws)) {
      if (tab.ending) continue; // its worktree is being removed: a git at work in the folder would hold it
      const folder = folderOf(tab, ws);
      if (!isRemote(tab) && !remoteGit(tab) && lookable(folder)) list.push(folder);
    }
  }
  return [...new Set(list)];
}

/** How long asks for git status and ports gather before one goes to the host. */
const GIT_DELAY = 300;
const PORTS_DELAY = 500;
/** How often git and the ports are looked at again while Termilly is in front. */
const REFRESH_EVERY_MS = 15 * SECOND_MS;
/** How long after a command starts its ports are looked at: a server takes a moment to listen. */
const PORTS_AFTER_START_MS = 4 * SECOND_MS;
/** How long after the workspaces change before their change asks for git again (they change in bursts). */
const WORKSPACES_QUIET_MS = 2 * SECOND_MS;
/** How long after the page starts the first look is. */
const FIRST_LOOK_MS = 2 * SECOND_MS;

function lookAtGit(force = false) {
  const list = folders();
  // Shells can visit thousands of directories. Retain the last known branch for
  // collapsed workspaces too, but forget folders that no open terminal uses.
  if (byFolder.size > list.length) {
    const used = new Set(list);
    for (const tab of state.tabs.values()) {
      const folder = tabFolder(tab);
      if (folder) used.add(folder);
    }
    for (const folder of byFolder.keys()) if (!used.has(folder)) byFolder.delete(folder);
  }
  if (list.length) send(PAGE.gitStatus, { folders: list, force });
}
const askGit = debounce(lookAtGit, GIT_DELAY);
/** The first look, as soon as the workspaces are there (main.js): their branches show with them. */
export function lookAtGitNow() {
  if (gitOn()) lookAtGit();
}
/** Asks the host for the visible folders' repositories (soon, once, however many things ask). */
export function refreshGit(force = false) {
  if (gitOn()) askGit(force);
}

const askPorts = debounce(() => send(PAGE.portsTerminals), PORTS_DELAY);
on(EVENTS.tabClosed, tab => { if (tab) portsByTab.delete(tab.id); });
export function refreshPorts() {
  if (portsOn()) askPorts();
}

onHost(HOST.gitStatus, m => {
  let changed = false;
  for (const { folder, state: s } of m.states ?? []) {
    if (s?.pending && byFolder.get(folder)) continue; // its counts are in: a first look knows less
    const before = JSON.stringify(byFolder.get(folder) ?? null);
    byFolder.set(folder, s ?? null);
    changed ||= before !== JSON.stringify(s ?? null);
  }
  if (changed) emit(EVENTS.workspaces);
});

onHost(HOST.portsTerminals, m => {
  // Each terminal's ports: a list, though protocol.js's type says one number.
  const next = /** @type {Record<string, number[]>} */ (/** @type {unknown} */ (m.ports ?? {}));
  let changed = false;
  for (const tab of state.tabs.values()) {
    const ports = (next[tab.id] ?? []).join(',');
    if ((portsByTab.get(tab.id) ?? []).join(',') !== ports) {
      portsByTab.set(tab.id, next[tab.id] ?? []);
      changed = true;
      activityChanged(tab, true);
    }
  }
  if (changed) emit(EVENTS.workspaces);
});

// When to look again: a command ended (a commit, a checkout, a server stopped), the window came back, the
// workspace changed; and every 15 s while Termilly is in front.
on(EVENTS.commandEnding, () => { refreshGit(true); refreshPorts(); });
on(EVENTS.gitChanged, () => refreshGit(true)); // the Git window changed a repository
// An agent in a worktree changed files: its row counts them (js/worktreeplace.js).
on(EVENTS.changes, tab => { if (/** @type {Tab | undefined} */ (tab)?.worktree) refreshGit(true); });
on(EVENTS.commandStarted, () => setTimeout(refreshPorts, PORTS_AFTER_START_MS)); // a server takes a moment to listen
on(EVENTS.workspaces, () => { if (!refreshing) { refreshing = true; refreshGit(); setTimeout(() => { refreshing = false; }, WORKSPACES_QUIET_MS); } });
let refreshing = false;
addEventListener('focus', () => { refreshGit(); refreshPorts(); });
setInterval(() => { if (document.hasFocus()) { refreshGit(); refreshPorts(); } }, REFRESH_EVERY_MS);
setTimeout(() => { refreshGit(); refreshPorts(); }, FIRST_LOOK_MS);

// ---- Showing it ----

/** A detached HEAD's name in the status bar. */
export const DETACHED_LABEL = 'detached';

/** @param {string | null | undefined} folder */
const gitOf = folder => (lookable(folder) ? byFolder.get(folder) ?? null : null);

/**
 * What the status bar's branch says on hover: the branch, its upstream, uncommitted changes, the last commit.
 * @param {RepoState} s
 */
export function repoTitle(s) {
  return [
    s.detached ? 'Detached HEAD' : `Branch ${s.branch}`,
    s.pending ? '' : s.upstream ? `tracking ${s.upstream}${s.ahead || s.behind ? ` (${s.ahead} ahead, ${s.behind} behind)` : ', up to date'}` : 'no upstream',
    s.pending ? '' : s.changed ? `${s.changed} changed file${s.changed === 1 ? '' : 's'}` : 'nothing to commit',
    s.lastCommit ? `last commit ${s.lastCommit}` : '',
    s.root,
  ].filter(Boolean).join('\n');
}

/**
 * The folder a terminal works in, for its branch: where its shell is now, else where it started.
 * @param {Tab} tab
 * @param {Workspace} ws
 */
const folderOf = (tab, ws) => tab.cwd ?? tab.startCwd ?? ws.cwd;

/**
 * The repository a terminal is in: reported by its shell on a server (remotehost.js), else looked up here. A
 * terminal on another machine (WSL, SSH, a container) has none here: its folder isn't one of this PC's, and the
 * workspace's folder it would fall back to is a different place.
 * @param {Tab} tab
 * @param {Workspace} ws
 * @returns {RepoState | null}
 */
const tabGit = (tab, ws) => remoteGit(tab) ?? (isRemote(tab) ? null : gitOf(folderOf(tab, ws)));

/**
 * The folder a terminal works in now, or null when its workspace is gone.
 * @param {Tab} tab
 */
export const tabFolder = tab => {
  const ws = wsById(tab.wsId);
  return ws ? folderOf(tab, ws) : null;
};

/**
 * The repository a workspace's folder is in, for the window's status bar; null when it's in none, on another
 * computer, or git status is off.
 * @param {Workspace | null | undefined} ws
 */
export const workspaceRepo = ws => (gitOn() && ws ? gitOf(ws.cwd) : null);

/**
 * The repository a workspace's Git shows: its folder's; where that's in none, the one its terminals on this PC work in,
 * as long as those in a repository are all in the same one.
 * @param {Workspace} ws
 * @returns {RepoState | null}
 */
export function workspaceGit(ws) {
  const own = gitOf(ws.cwd);
  if (own) return own;
  const repos = tabsOf(ws).flatMap(tab => (remoteGit(tab) ? [] : tabGit(tab, ws) ?? []));
  return repos.every(repo => repo.root === repos[0].root) ? repos[0] ?? null : null;
}

/**
 * The repository a terminal works in, for its status bar; null when it's in none, or git status is off.
 * @param {Tab} tab
 */
export const tabRepo = tab => {
  const ws = wsById(tab.wsId);
  return gitOn() && ws ? tabGit(tab, ws) : null;
};

/**
 * A terminal row's extras: the ports its programs listen on.
 * @param {Tab} tab
 */
export function tabProjectHtml(tab) {
  let html = '';
  if (portsOn()) {
    for (const port of portsByTab.get(tab.id) ?? []) {
      html += `<span class="port-chip" data-port="${port}" title="Listening on port ${port}. Click to open http://localhost:${port}" role="button">:${port}</span>`;
    }
  }
  return html;
}

/**
 * The repository a folder is in, as last looked at (null when it isn't in one, or not looked at yet).
 * @param {string | null | undefined} folder
 */
export const repoOf = folder => gitOf(folder);

/** What a repository's branch is called; null when it isn't known. @param {RepoState | null | undefined} repo */
export const branchName = repo => (repo?.detached ? DETACHED_LABEL : repo?.branch ?? null);

/**
 * What EVENTS.openGit needs for a terminal's repository: on the server, as its integration reported it, or here. Null when it's in none.
 * @param {Tab} tab
 */
export function gitPlaceOf(tab) {
  const remote = remoteGit(tab);
  if (remote) return { folder: remote.root, remote: tab.id, agent: tab };
  return repoOf(tab.cwd) ? { folder: tab.cwd, agent: tab } : null;
}

/**
 * A terminal's listening ports (for its menu).
 * @param {Tab} tab
 */
export const portsOf = tab => portsByTab.get(tab.id) ?? [];

/** @param {number | string} port */
export const openPort = port => send(PAGE.openUrl, { url: `http://localhost:${port}` });

/**
 * A terminal whose shell runs on a server: its folders aren't this PC's.
 * @param {Tab | null | undefined} tab
 */
export const onServer = tab => !!tab && (!!remoteGit(tab) || isSsh(tab));
