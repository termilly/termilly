// @ts-check
// Sessions Termilly starts itself (a team member's, a worker's) aren't the user's own conversations: the host is told
// each one's session as its agent reports it, and search lists them only when asked to (js/paletteconversations.js).

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { on, EVENTS } from './store.js';
import { AGENT_KIND } from './constants.js';

/** The sessions already told, by agent and session. @type {Set<string>} */
const told = new Set();

on(EVENTS.agent, (/** @type {Tab} */ tab) => {
  const session = tab?.agent?.session;
  if (!session || !(tab.team || tab.worker)) return;
  const agent = tab.agent?.kind ?? AGENT_KIND.claude;
  const key = `${agent} ${session}`;
  if (told.has(key)) return;
  told.add(key);
  send(PAGE.conversationsOwn, { agent, session });
});
