// @ts-check
// Which closed terminals ran an agent that can be resumed: the sidebar's Recently closed Agents (js/sidebargrouprows.js)
// and search's view of them (js/palette.js) list only those. The rest are in search's Recently closed, as any terminal is.

import { savedAgentSession } from './agentsession.js';

/**
 * Whether a closed terminal kept its agent's conversation, so reopening it resumes it.
 * @param {{ agentKind?: string, agentSession?: string }} entry
 */
export const isAgentEntry = entry => !!savedAgentSession(entry);
