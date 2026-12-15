// @ts-check
// An agent's guides (js/guides.js) as it starts, so the user's prompt stays as they typed it: the host asks when its
// session starts (AgentGuides.cs) and hands the text to the agent besides the prompt. The Chat view shows them folded under
// the first prompt (js/compactlines.js).

import { state, emit, EVENTS } from './store.js';
import { addApiMethods } from './api.js';
import { firstGuides } from './guides.js';
import { guidesText } from './guiderules.js';

/**
 * Whether a terminal's agent gets its guides so: not one Termilly started on a prompt of its own (a worker, a reviewer, a
 * team's member, a To do task's, a schedule's), which says itself what to do with the work.
 * @param {Tab | undefined} tab
 * @returns {tab is Tab}
 */
const getsGuides = tab => !!tab && !tab.virtual && !tab.worker && !tab.team && !tab.briefed;

/**
 * The text a terminal's agent starts with; empty for none.
 * @param {{ pane?: string, session?: string | null }} asked
 */
async function guidesAtStart({ pane, session }) {
  const tab = state.tabs.get(pane ?? '');
  const text = getsGuides(tab) ? guidesText(await firstGuides(tab)) : '';
  if (tab) {
    tab.guides = text ? { session: session ?? null, text } : null;
    emit(EVENTS.tab, tab);
  }
  return { text };
}

addApiMethods({ guides: guidesAtStart });
