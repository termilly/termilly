// @ts-check
// Bringing terminals back after a restart or crash (SessionSnapshot.cs keeps it, encrypted): every half minute,
// and once more on exit, each terminal's last lines and running agent session are saved. At the next start they
// come back dimmed above a fresh prompt, without a word about it: that's what Termilly does. A Claude Code or Codex
// session that was running picks up again by itself (`claude --resume <session>`, `codex resume <session>` at the first
// prompt, in the folder it was in); a hibernated one stays hibernated until its terminal is opened.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, finalSave, resumeAgentCommand, isSsh, lastFolderOf } from './store.js';
import { bufferLines, scrolledBack, prepareStart, isHeld, localFolder } from './terminals.js';
import { markHibernated } from './hibernate.js';
import { startResuming, resumeTyped } from './resuming.js';
import { resumeStep } from './startuplog.js';
import { resumableKind } from './agentkinds.js';
import { AGENT_KIND, SETTING_VALUES, SNAPSHOT_FIELD } from './constants.js';
import { showClosing, painted } from './closing.js';
import { resumeCommand, attachFor } from './resume.js';
import { savedInSnapshot } from './agentoutput.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { restoreSession } = SETTING_VALUES;

const EVERY = 30000;
const SESSION_ID = /^[0-9a-f][0-9a-f-]{7,63}$/i;

/**
 * Where a saved terminal was scrolled to: lines back from the end, or null for the bottom (also when the snapshot
 * doesn't say, one from before 1.1.0).
 * @param {any} s
 */
const scrollOf = s => (Number.isInteger(s.scroll) && s.scroll > 0 ? s.scroll : null);

/**
 * The folder a saved terminal's Claude Code session belongs to, or null: a path without control characters.
 * @param {any} s
 */
const folderOf = s => (typeof s.agentFolder === 'string' && s.agentFolder && !/[\x00-\x1f\x7f]/.test(s.agentFolder) ? s.agentFolder : null);

/**
 * Which agent a saved terminal's session is, or null when it can't be resumed: Claude Code when it isn't said (all were, before Codex).
 * @param {any} s
 */
const kindOf = s => resumableKind(s.agentKind);

/**
 * How the host starts a terminal's agent session again at the next start, before the page is up (AgentStart in
 * AgentStarts.cs): for one that resumes by itself then (applySnapshot), in a local shell, in the agent's folder, at
 * the terminal's size now. Null for the rest (hibernated, set aside, over SSH, a tmux pane, not open yet): those
 * start as they always did.
 * @param {Tab} tab
 * @param {string | null} session
 * @param {string} kind
 * @param {string | null} folder
 * @param {boolean} hibernated
 * @returns {AgentStart | null}
 */
function agentStartOf(tab, session, kind, folder, hibernated) {
  const term = tab.view?.term;
  const local = localFolder(folder ?? lastFolderOf(tab));
  const command = session ? resumeAgentCommand(session, kind) : null;
  if (!command || hibernated || tab.setAside || tab.virtual || isSsh(tab) || !term || !local) return null;
  return { profile: tab.profile, folder: local, env: tab.env ?? null, command, cols: term.cols, rows: term.rows };
}

/** What each open terminal shows now, in SessionSnapshot's shape. */
function snapshot() {
  /** @type {Record<string, object>} */
  const tabs = {};
  for (const tab of state.tabs.values()) {
    // A terminal still waiting to open after a start keeps what it was going to show; so does one set aside since.
    const waiting = isHeld(tab) || (tab.setAside && !tab.view?.term) ? (tab.start?.output ?? { lines: [], scroll: null }) : null;
    if ((!tab.view?.term && !waiting) || tab.noHistory) continue;
    // A session still waiting to resume (its shell hasn't shown a prompt yet) is kept for the next start too.
    const session = tab.agent?.session ?? tab.hibernated?.session ?? tab.start?.resumeSession;
    // The whole scrollback: it all comes back. Not Claude Code's, which draws its session again (js/agentoutput.js).
    const lines = waiting ? waiting.lines : savedInSnapshot(tab) ? bufferLines(tab) : [];
    const agentSession = session && SESSION_ID.test(session) ? session : null;
    const agentFolder = tab.agent?.folder ?? tab.hibernated?.folder ?? tab.start?.resumeFolder ?? null;
    // The agent of the session kept, from the same place as the session.
    const agentKind = (tab.agent?.session ? tab.agent.kind : tab.hibernated?.session ? tab.hibernated.kind : tab.start?.resumeKind) ?? AGENT_KIND.claude;
    const hibernated = !tab.agent?.session && !!tab.hibernated;
    tabs[tab.id] = {
      lines,
      scroll: waiting ? (waiting.scroll ?? null) : scrolledBack(tab, lines), // null at the bottom
      agentSession, agentFolder, agentKind, hibernated,
      [SNAPSHOT_FIELD.agentStart]: agentStartOf(tab, agentSession, agentKind, agentFolder, hibernated),
    };
  }
  return { savedAt: Date.now(), tabs };
}

const enabled = () => state.settings.session.restore === restoreSession.scrollback;

/** The last snapshot sent, without its time: an unchanged one isn't sent again (the whole scrollback is big). */
let lastSent = '';
setInterval(() => {
  if (!enabled() || !state.tabs.size) return;
  const now = snapshot();
  const same = JSON.stringify(now.tabs);
  if (same === lastSent) return;
  lastSent = same;
  send(PAGE.snapshotSave, { snapshot: now });
}, EVERY);

// Termilly is closing: one last, current snapshot, then the host closes.
onHost(HOST.snapshotRequest, async () => {
  // Saved as things are, before the windows close (they'd put their terminals back otherwise).
  finalSave();
  showClosing('Saving what your terminals show');
  await painted();
  send(PAGE.snapshotSave, { snapshot: snapshot(), final: true });
  showClosing('Closing the terminals');
});

/**
 * Its shell ended with the background host (Settings › General turned it off or stopped its shells): an agent that
 * had a conversation there resumes in its folder when the terminal starts again, at a key, a reconnect or Termilly's
 * next start (the snapshot keeps tab.start's session). Called before the exit forgets the agent.
 * @param {Tab} tab
 */
export function resumeAfterHost(tab) {
  const agent = tab.agent;
  if (!agent?.hadTurn || !agent.session || !SESSION_ID.test(agent.session)) return;
  const server = isSsh(tab);
  if (server && attachFor(tab)) return; // in tmux or screen on the server: the agent runs on, and the reconnect attaches to it
  const kind = resumableKind(agent.kind);
  if (!kind) return;
  if (agent.folder) {
    tab.lastCwd = agent.folder;
    if (server) tab.remoteCwd = agent.folder;
    else tab.cwd = agent.folder;
  }
  // On a server the shell starts in the login folder: back to the agent's first (a reconnect goes there anyway).
  const back = server ? resumeCommand(agent.folder, null) : null;
  const resume = resumeAgentCommand(agent.session, kind);
  const command = back ? `${back}; ${resume}` : resume;
  prepareStart(tab, { resumeSession: agent.session, resumeKind: kind, resumeFolder: agent.folder ?? null, command, afterHost: command });
}

/**
 * What a terminal's profile types at its first prompt (Claude Code: claude), or null.
 * @param {Tab} tab
 */
const startCommandOf = tab => state.profiles.find(p => p.id === tab.profile)?.startCommand ?? null;

/**
 * At start: gives each restored terminal its saved lines (shown dimmed by writeRestoredOutput). A Claude Code
 * session that was running resumes by itself at the shell's first prompt (terminals.js types its start command);
 * a hibernated one waits for its terminal to be opened (hibernate.js). Nothing else runs by itself.
 * @param {any} saved
 * @param {string[]} [earlyStarted] the terminals whose sessions the host started before the page was up (EarlyAgents)
 */
export function applySnapshot(saved, earlyStarted = []) {
  if (!enabled() || !saved?.tabs) return;
  const early = new Set(earlyStarted);
  for (const tab of state.tabs.values()) {
    const s = saved.tabs[tab.id];
    if (!s) continue;
    if (Array.isArray(s.lines) && s.lines.length) prepareStart(tab, { output: { lines: s.lines, closedAt: saved.savedAt, resurrected: true, scroll: scrollOf(s) } });
    const kind = kindOf(s);
    const session = s.agentSession && SESSION_ID.test(s.agentSession) ? s.agentSession : null;
    const command = session && kind ? resumeAgentCommand(session, kind) : null;
    const folder = command ? folderOf(s) : null;
    // The session resumes in its own folder: the shell may have moved on from it (`cd x && claude`) before the
    // prompt that would have said so. Over SSH that folder is typed (resume.js), so it's checked here.
    if (folder) tab.lastCwd = folder;
    // One set aside resumes only when it's brought back, as a hibernated one does when it's opened.
    if (command && kind && (s.hibernated || tab.setAside)) {
      markHibernated(tab, session, saved.savedAt, folder, kind);
    } else if (command && kind && early.has(tab.id)) {
      // Its shell started before the page was up and typed the command itself: the page waits for the agent, and
      // types the command again only if the shell is still at its prompt a while later (resumeTyped).
      prepareStart(tab, { resumeSession: session, resumeKind: kind });
      startResuming(tab, session, kind, true);
      resumeTyped(tab, command);
      resumeStep(tab.id, 'command typed before the page was up');
    } else if (command && kind) {
      prepareStart(tab, { resumeSession: session, resumeKind: kind, command });
      startResuming(tab, session, kind);
    } else if (startCommandOf(tab)) {
      prepareStart(tab, { command: startCommandOf(tab) }); // a Claude Code terminal with nothing to resume: a new claude
    }
  }
}
