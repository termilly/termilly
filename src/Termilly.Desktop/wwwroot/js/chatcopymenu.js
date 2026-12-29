// @ts-check
// A chat's menu entries that copy it, hand it to another agent and bring a copy's result back (js/chatcopy.js,
// js/chatpicker.js), in the terminal's menu and on a prompt's right-click.

import { runningAgent, tabTitle } from './store.js';
import { SEPARATOR } from './popups.js';
import { ICONS, badgeHtml } from './ui.js';
import { agentKind } from './agentkinds.js';
import { repoOf, tabFolder } from './gitstatus.js';
import { WORKS_IN, WORKS_IN_LABEL } from './worksinrules.js';
import { NEW_WORKTREE } from './nextpromptrules.js';
import { chatPrompts, promptsIn } from './compact.js';
import { talkOf } from './chatsummary.js';
import { isOwnChat } from './handover.js';
import { copyChat, bringBack, firstChatOf, isWritingBack } from './chatcopy.js';
import { otherAgents, pickToHandTo } from './chatpicker.js';
import { isEarlier } from './chatearlier.js';
import { WORDS, copyDetail, cantCopy, backLabel, copies } from './handoverrules.js';

/** @typedef {import('./popups.js').MenuEntry} MenuEntry */
/** @typedef {import('./popups.js').MenuItem} MenuItem */
/** @typedef {import('./compactlines.js').CompactLine} CompactLine */

/** The feed a prompt's element is in (js/compact.js). */
const FEED = '.cv-feed';

/**
 * Where a copy works.
 * @param {Tab} tab
 * @param {CompactLine | null} line the prompt it ends before
 * @returns {MenuItem[]}
 */
const places = (tab, line) => [
  { label: WORKS_IN_LABEL[WORKS_IN.folder], detail: WORDS.folderDetail, icon: ICONS.folder, action: () => void copyChat(tab, { away: false, line }) },
  { label: NEW_WORKTREE, detail: WORDS.worktreeDetail, icon: ICONS.worktree, disabled: !repoOf(tabFolder(tab)), action: () => void copyChat(tab, { away: true, line }) },
];

/**
 * What a terminal's menu offers for the chat in it: nothing where no agent of the user's own runs.
 * @param {Tab} tab
 * @returns {MenuEntry[]}
 */
export function chatMenuItems(tab) {
  if (!isOwnChat(tab)) return [];
  const kind = runningAgent(tab);
  const { short } = agentKind(kind);
  const may = copies(kind);
  const others = otherAgents(tab);
  const first = firstChatOf(tab);
  return [
    SEPARATOR,
    { id: 'copyChat', label: WORDS.copy, detail: may ? copyDetail(short) : cantCopy(short), icon: ICONS.copy, disabled: !may || !talkOf(tab), submenu: () => places(tab, null) },
    ...(others.length ? [{
      id: 'handOver', label: WORDS.hand, detail: WORDS.handDetail, icon: ICONS.move,
      submenu: () => others.map(agent => ({ label: agentKind(agent).short, icon: badgeHtml({ icon: agentKind(agent).icon }), action: () => pickToHandTo(tab, agent) })),
    }] : []),
    ...(first ? [{ id: 'bringBack', label: backLabel(tabTitle(first)), detail: WORDS.backDetail, icon: ICONS.move, disabled: isWritingBack(tab) || !talkOf(tab), action: () => void bringBack(tab) }] : []),
    SEPARATOR,
  ];
}

/**
 * What a right-click on one of a chat's prompts adds.
 * @param {Tab} tab
 * @param {Element | null} prompt its element in the feed
 * @returns {MenuItem[]}
 */
export function promptMenuItems(tab, prompt) {
  const feed = /** @type {HTMLElement | null | undefined} */ (prompt?.closest(FEED));
  if (!prompt || !feed || !isOwnChat(tab) || !copies(runningAgent(tab)) || !talkOf(tab)) return [];
  const at = promptsIn(feed).indexOf(/** @type {HTMLElement} */ (prompt));
  const line = chatPrompts(tab).find(own => own.at === at)?.line;
  // An agent before's: this one can't copy from there.
  return line && !isEarlier(line) ? [{ label: WORDS.here, detail: WORDS.hereDetail, icon: ICONS.copy, submenu: () => places(tab, line) }] : [];
}
