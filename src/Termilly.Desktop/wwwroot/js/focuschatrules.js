// @ts-check
// A chat in Focus (js/focuschat.js), rules only: how wide it is, when there's room for the lists beside it, which prompt
// the feed is at, and what's in the list of terminals.

import { SETTING_VALUES } from './constants.js';

const { focusChatWidth } = SETTING_VALUES;

/** The chat's width in pixels, by the setting. Narrow is the empty workspace's page's own (css/emptyworkspace.css). */
const WIDTHS = /** @type {Readonly<Record<string, number>>} */ (Object.freeze({ [focusChatWidth.narrow]: 640, [focusChatWidth.normal]: 820, [focusChatWidth.wide]: 1080 }));
/** What a list takes at each side: its 200px, the 28px to the chat, and 2px of the window's edge (css/focuschat.css). */
const LIST_ROOM_PX = 230;
/** A prompt this near the feed's top is the one being read: a jump to it leaves this much over it. */
const NEAR_TOP_PX = 40;
/** Within this many pixels of its end, a feed is at its end. */
const END_SLACK_PX = 2;

/** @param {string | undefined} setting */
export const chatWidth = setting => WIDTHS[setting ?? ''] ?? WIDTHS[focusChatWidth.default];

/**
 * Whether a list fits at each side of the chat.
 * @param {number} room the workspace's width
 * @param {string | undefined} setting
 */
export const listsFit = (room, setting) => room >= chatWidth(setting) + 2 * LIST_ROOM_PX;

/**
 * Which prompt a feed is at: the last one that starts over its top or just under it, or at its end the newest one.
 * @param {number} count how many prompts there are
 * @param {(i: number) => number} topOf where one starts, from the top of what the feed shows; asked of as few as it takes
 * @param {{ scrollTop: number, clientHeight: number, scrollHeight: number }} feed
 * @returns {number} its index; -1 for none
 */
export function promptAt(count, topOf, feed) {
  if (!count || feed.scrollHeight - feed.scrollTop - feed.clientHeight <= END_SLACK_PX) return count - 1;
  let at = 0, end = count;
  while (end - at > 1) {
    const middle = Math.floor((at + end) / 2);
    if (topOf(middle) <= NEAR_TOP_PX) at = middle;
    else end = middle;
  }
  return at;
}

/**
 * The terminals listed beside a chat, under their headings: what it started, or for one that was started itself, who
 * started it and what else that one started.
 * @template {{ id: string }} T
 * @param {T[]} family js/focusviewrules.js familyOf: the one it all started from first
 * @param {string} id the chat's terminal
 * @returns {{ heading: string, tabs: T[] }[]}
 */
export function familyLists(family, id) {
  const [lead, ...started] = family;
  if (!lead) return [];
  if (lead.id === id) return [{ heading: 'Started by it', tabs: started }];
  const others = started.filter(tab => tab.id !== id);
  return [{ heading: 'Started by', tabs: [lead] }, ...(others.length ? [{ heading: 'Also started', tabs: others }] : [])];
}
