// @ts-check
// The agent session a terminal holds, as it's kept: in the snapshot a restart brings back (snapshot.js) and in a
// closed terminal's history entry (panes.js), so that reopening it resumes the conversation (palette.js reopen).

import { resumableKind } from './agentkinds.js';
import { AGENT_KIND } from './constants.js';

/** A session id as the agents write them: what's typed after `--resume` must be nothing else. */
export const SESSION_ID = /^[0-9a-f][0-9a-f-]{7,63}$/i;

/** @typedef {{ agentSession: string, agentKind: string, agentFolder: string | null }} KeptAgentSession */
/** @typedef {{ session: string, kind: string, folder: string | null }} AgentSessionToResume */

/**
 * The session a terminal holds, in a kept entry's fields, or null: its running agent's, a hibernated one's, or one
 * still waiting to resume (its shell hasn't shown a prompt yet).
 * @param {Tab} tab
 * @returns {KeptAgentSession | null}
 */
export function agentSessionOf(tab) {
  const session = tab.agent?.session ?? tab.hibernated?.session ?? tab.start?.resumeSession;
  if (!session || !SESSION_ID.test(session)) return null;
  // The agent and folder of the session kept, from the same place as the session.
  const from = tab.agent?.session ? tab.agent : tab.hibernated?.session ? tab.hibernated : null;
  const kind = (from ? from.kind : tab.start?.resumeKind) ?? AGENT_KIND.claude;
  const folder = tab.agent?.folder ?? tab.hibernated?.folder ?? tab.start?.resumeFolder ?? null;
  return { agentSession: session, agentKind: kind, agentFolder: folder };
}

/**
 * What a closing terminal keeps of its agent's session: none for a new agent that never had a turn, as there's no
 * conversation yet to resume. A resumed one has it, before its next turn too.
 * @param {Tab} tab
 */
export function closedAgentSessionOf(tab) {
  if (tab.agent?.session && !tab.agent.hadTurn && tab.agent.session !== tab.resumedSession) return null;
  return agentSessionOf(tab);
}

/**
 * A kept session read back, or null when it can't be resumed: Claude Code when the agent isn't said (all were,
 * before Codex); a folder with control characters in it is left out.
 * @param {{ agentSession?: unknown, agentKind?: unknown, agentFolder?: unknown }} saved
 * @returns {AgentSessionToResume | null}
 */
export function savedAgentSession(saved) {
  const { agentSession: session, agentFolder: folder } = saved;
  if (typeof session !== 'string' || !SESSION_ID.test(session)) return null;
  const kind = resumableKind(typeof saved.agentKind === 'string' ? saved.agentKind : null);
  if (!kind) return null;
  return { session, kind, folder: typeof folder === 'string' && folder && !/[\x00-\x1f\x7f]/.test(folder) ? folder : null };
}
