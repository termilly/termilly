// @ts-check
// Bringing terminals back after a restart or crash (SessionSnapshot.cs keeps it, encrypted): every half minute,
// and once more on exit, each terminal's last lines and running agent session are saved. At the next start they
// come back dimmed above a fresh prompt, without a word about it: that's what Termilly does. A Claude Code or Codex
// session that was running picks up again by itself (`claude --resume <session>`, `codex resume <session>` at the first
// prompt, in the folder it was in); a hibernated one stays hibernated until its terminal is opened.

import { PAGE, HOST } from './protocol.js';
import { send, onHost } from './host.js';
import { state, activeWs, finalSave, resumeAgentCommand, isSsh, lastFolderOf } from './store.js';
import { snapshotOrder } from './heldorder.js';
import { bufferLines, scrolledBack, prepareStart, isHeld, outputToShow, localFolder } from './terminals.js';
import { markHibernated } from './hibernate.js';
import { startResuming, resumeTyped } from './resuming.js';
import { resumeStep } from './startuplog.js';
import { resumableKind, SESSION_ID } from './agentkinds.js';
import { AGENT_KIND, SETTING_VALUES, SNAPSHOT_FIELD } from './constants.js';
import { showClosing, painted } from './closing.js';
import { resumeCommand, attachFor } from './resume.js';
import { sharedLines } from './scrollback.js';
import { savedInSnapshot } from './agentoutput.js';
import { restartAgentSessionOf, savedAgentSession } from './agentsession.js';

/** @typedef {import('./agentsession.js').AgentSessionToResume} AgentSessionToResume */

/** The choices of the settings used here (C#'s SettingValues). */
const { restoreSession } = SETTING_VALUES;

const EVERY = 30000;

/**
 * Where a saved terminal was scrolled to: lines back from the end, or null for the bottom (also when the snapshot
 * doesn't say, one from before 1.1.0).
 * @param {any} s
 */
const scrollOf = s => (Number.isInteger(s.scroll) && s.scroll > 0 ? s.scroll : null);

/**
 * The terminal's colours, which the host tells an agent that asks before the page can (EarlyShell.cs).
 * @param {any} term xterm
 */
const colorsOf = term => ({ foreground: term.options.theme?.foreground ?? null, background: term.options.theme?.background ?? null });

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
  const { env } = tab.handing ?? tab.handoverRecovery ?? tab;
  return { profile: tab.profile, folder: local, env: env ?? null, command, cols: term.cols, rows: term.rows, ...colorsOf(term) };
}

/** @type {string[]} */
const emptyLines = [];

/** What each open terminal shows now. The final save always takes a fresh, synchronous read.
 * @param {Map<Tab, string[]>} [prepared]
 */
function snapshot(prepared) {
  /** @type {Record<string, object>} */
  const tabs = {};
  for (const tab of snapshotOrder([...state.tabs.values()], state.activeId, activeWs()?.focusId)) {
    // A terminal still waiting to open after a start, or still writing it, keeps what it was going to show; so does one
    // set aside since.
    const toShow = outputToShow(tab);
    const waiting = isHeld(tab) || toShow || (tab.setAside && !tab.view?.term) ? (toShow ?? tab.start?.output ?? { lines: emptyLines, scroll: null }) : null;
    if ((!tab.view?.term && !waiting) || tab.noHistory) continue;
    // A session still waiting to resume (its shell hasn't shown a prompt yet) is kept for the next start too.
    const { agentSession, agentKind, agentFolder } = restartAgentSessionOf(tab) ?? { agentSession: null, agentKind: AGENT_KIND.claude, agentFolder: null };
    // The whole scrollback: it all comes back. Not Claude Code's, which draws its session again (js/agentoutput.js).
    const lines = waiting ? waiting.lines : savedInSnapshot(tab) ? (prepared?.get(tab) ?? bufferLines(tab)) : emptyLines;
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

// Compare the small fields and stable output identities. Don't retain a second serialized
// copy of every terminal, or keep a closed terminal alive until the next save.
/** @type {WeakMap<object, number>} */
const versions = new WeakMap();
let version = 0;
/** @param {object} lines */
function versionOf(lines) {
  if (!versions.has(lines)) versions.set(lines, ++version);
  return versions.get(lines);
}

let lastSent = '';
let saving = false;
let closing = false;
async function saveChanges() {
  if (saving || closing || !enabled() || !state.tabs.size) return;
  saving = true;
  try {
    const prepared = new Map();
    for (const tab of state.tabs.values()) {
      const term = tab.view?.term;
      if (!term || tab.noHistory || outputToShow(tab) || !savedInSnapshot(tab)) continue;
      const cancelled = () => closing || !enabled() || tab.view?.term !== term || !!tab.noHistory;
      const lines = await sharedLines(term, state.settings.terminal.scrollback, cancelled);
      if (closing || !enabled()) return;
      if (!cancelled()) prepared.set(tab, lines);
    }
    const now = snapshot(prepared);
    const signature = JSON.stringify(now.tabs, (key, value) => key === 'lines' && Array.isArray(value) ? versionOf(value) : value);
    if (signature === lastSent) return;
    send(PAGE.snapshotSave, { snapshot: now });
    lastSent = signature;
  } finally {
    saving = false;
  }
}
setInterval(saveChanges, EVERY);

// Termilly is closing: one last, current snapshot, then the host closes.
onHost(HOST.snapshotRequest, async () => {
  // Saved as things are, before the windows close (they'd put their terminals back otherwise).
  closing = true;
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
  const command = resumeIn(tab, agent.session, kind, agent.folder ?? null);
  prepareStart(tab, { resumeSession: agent.session, resumeKind: kind, resumeFolder: agent.folder ?? null, command, afterHost: command });
}

/**
 * The command that resumes a session in a terminal: on a server, whose shell starts in the login folder, it goes back
 * to the agent's folder first (a reconnect goes there anyway).
 * @param {Tab} tab
 * @param {string} session
 * @param {string} kind which agent (AGENT_KIND)
 * @param {string | null} folder
 */
function resumeIn(tab, session, kind, folder) {
  const back = isSsh(tab) ? resumeCommand(folder, null) : null;
  const resume = resumeAgentCommand(session, kind);
  return back ? `${back}; ${resume}` : resume;
}

/**
 * A closed terminal reopened with its agent's session (palette.js reopen), before its shell starts: the session
 * resumes at its first prompt, in the agent's folder, as one does after a restart.
 * @param {Tab} tab
 * @param {AgentSessionToResume} saved
 */
export function resumeWhenReopened(tab, { session, kind, folder }) {
  if (folder) {
    tab.lastCwd = folder;
    if (isSsh(tab)) tab.remoteCwd = folder;
  }
  prepareStart(tab, { resumeSession: session, resumeKind: kind, resumeFolder: folder, command: resumeIn(tab, session, kind, folder) });
  startResuming(tab, session, kind);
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
    const kept = savedAgentSession(s);
    const command = kept ? resumeAgentCommand(kept.session, kept.kind) : null;
    if (!kept || !command) {
      if (startCommandOf(tab)) prepareStart(tab, { command: startCommandOf(tab) }); // a Claude Code terminal with nothing to resume: a new claude
      continue;
    }
    const { session, kind, folder } = kept;
    // The session resumes in its own folder: the shell may have moved on from it (`cd x && claude`) before the
    // prompt that would have said so. Over SSH that folder is typed (resume.js), so it's checked here.
    if (folder) tab.lastCwd = folder;
    // One set aside resumes only when it's brought back, as a hibernated one does when it's opened.
    if (s.hibernated || tab.setAside) {
      markHibernated(tab, session, saved.savedAt, folder, kind);
    } else if (early.has(tab.id)) {
      // Its shell started before the page was up and typed the command itself: the page waits for the agent, and
      // types the command again only if the shell is still at its prompt a while later (resumeTyped).
      prepareStart(tab, { resumeSession: session, resumeKind: kind, resumeFolder: folder });
      startResuming(tab, session, kind, true);
      resumeTyped(tab, command);
      resumeStep(tab.id, 'command typed before the page was up');
    } else {
      prepareStart(tab, { resumeSession: session, resumeKind: kind, resumeFolder: folder, command });
      startResuming(tab, session, kind);
    }
  }
}
