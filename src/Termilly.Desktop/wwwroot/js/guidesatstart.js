// @ts-check
// An agent's guides (js/guides.js) as it starts, so the user's prompt stays as they typed it: the host asks when its
// session starts (AgentGuides.cs) and hands the text to the agent besides the prompt.

import { state } from './store.js';
import { addApiMethods } from './api.js';
import { firstGuides } from './guides.js';
import { guidesText } from './guiderules.js';
import { ownGroups } from './owngroups.js';
import { groupsGuide } from './owngrouprules.js';

/**
 * Whether a session is the one Termilly started on a prompt of its own in this terminal (a To do task's, a schedule's):
 * the first to ask after that. One the user starts there later is their own.
 * @param {Tab} tab
 * @param {string | null} session
 */
function isBriefed(tab, session) {
  if (tab.briefed === true) {
    tab.briefed = session;
    return true;
  }
  return !!session && tab.briefed === session;
}

/**
 * Whether a terminal's agent gets its guides so: not one Termilly started on a prompt of its own (a worker, a reviewer and
 * a team's member too), which says itself what to do with the work.
 * @param {Tab} tab
 * @param {string | null} session
 */
const getsGuides = (tab, session) => !isBriefed(tab, session) && !tab.virtual && !tab.worker && !tab.team;

/**
 * What the user wants in their own sidebar groups, for an agent they talk to: one Termilly started on a To do task or a
 * schedule too. A worker and a team's member report to who started them.
 * @param {Tab} tab
 */
const groupsText = tab => (tab.virtual || tab.worker || tab.team ? '' : groupsGuide(ownGroups()));

/**
 * The text a terminal's agent starts with; empty for none.
 * @param {{ pane?: string, session?: string | null }} asked
 */
async function guidesAtStart({ pane, session = null }) {
  const tab = state.tabs.get(pane ?? '');
  // The window is still bringing its terminals back: the host asks again at the next prompt.
  if (!tab) throw new Error('There’s no such terminal yet.');
  const guides = getsGuides(tab, session) ? await firstGuides(tab) : [];
  return { text: guidesText([...guides, groupsText(tab)]) };
}

addApiMethods({ guides: guidesAtStart });
