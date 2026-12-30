// @ts-check
// The news of a chat and all it started, for Agentic's time line (js/agenticpane.js) and the one beside a chat
// (js/focustimeline.js), and where a click on news goes.

import { state, tabsOf } from './store.js';
import { focusTab } from './panes.js';
import { familyInFront } from './focusviewrules.js';
import { terminalsOf } from './closedorigin.js';
import { isCompact, chatPrompts, promptsIn, scrollToPrompt } from './compact.js';
import { openSent } from './sentlines.js';
import { stepsOf } from './workspacenews.js';

/** @typedef {import('./agenticrules.js').News} News */

/**
 * The news of a chat and what it started, also by the terminals they were before they were reopened, and from the
 * workspace one was moved from.
 * @param {Tab} chat @param {Tab[]} kids @returns {News[]}
 */
export function newsOf(chat, kids) {
  const own = new Set(terminalsOf(chat)), nowIn = new Map([chat, ...kids].flatMap(t => terminalsOf(t).map(id => [id, t.id])));
  const noted = state.workspaces.flatMap(w => w.news ?? []).filter(one => own.has(one.chat) || nowIn.has(one.tab)).map(one => ({ ...one, tab: nowIn.get(one.tab) ?? one.tab }));
  return [...noted, ...[chat, ...kids].flatMap(stepsOf)];
}

/** Goes to a terminal, its chat at the prompt that was answered then. @param {Tab} tab @param {number} at */
function goTo(tab, at) {
  focusTab(tab);
  const feed = tab.compact?.el?.querySelector('.cv-feed');
  if (!at || !feed || !isCompact(tab)) return;
  const prompt = chatPrompts(tab).findLast(p => Number(p.line.at) <= at);
  if (prompt) requestAnimationFrame(() => scrollToPrompt(/** @type {HTMLElement} */ (feed), promptsIn(/** @type {HTMLElement} */ (feed))[prompt.at]));
}

/**
 * Goes to whose news it is: its terminal, at the prompt of then, or the chat of one closed since.
 * @param {Workspace} ws @param {string} id @param {number} at
 */
export function goToNews(ws, id, at) {
  const tab = state.tabs.get(id);
  if (tab) return goTo(tab, at);
  const chat = familyInFront(tabsOf(ws), ws.focusId)?.tab, sent = chat?.sentPrompts?.find(s => s.id === id);
  if (chat && sent) openSent(chat, sent, undefined);
}
