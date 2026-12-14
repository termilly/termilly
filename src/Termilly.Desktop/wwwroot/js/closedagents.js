// @ts-check
// Which closed terminals ran an agent: the sidebar's Recently closed Agents (js/sidebargrouprows.js) and search's view of
// them (js/palette.js) list only those.

import { state } from './store.js';
import { isAgentProfile } from './newkinds.js';
import { savedAgentSession } from './agentsession.js';

/**
 * Whether a closed terminal ran an agent: it kept the agent's conversation (older entries name no agent), or its profile starts one.
 * @param {{ agentKind?: string, agentSession?: string, profile: string }} entry
 */
export function isAgentEntry(entry) {
  if (entry.agentKind || savedAgentSession(entry)) return true;
  const profile = state.profiles.find(p => p.id === entry.profile);
  return !!profile && isAgentProfile(profile);
}
