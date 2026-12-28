// @ts-check
// What a chat has that goes along to another agent, or stays (js/handoverrules.js says it in words).

import { runningBackground } from './store.js';
import { chatPrompts } from './compact.js';
import { chatText } from './chattext.js';
import { isEarlier } from './chatearlier.js';

/** A picture's mark in a prompt (js/compactpictures.js). */
const PICTURE = /\[Image #\d+\]/g;

/**
 * @param {Tab} tab
 * @returns {import('./handoverrules.js').Along}
 */
export function alongOf(tab) {
  // What an agent before was asked is in the summary this one was given.
  const prompts = chatPrompts(tab).filter(({ line }) => !isEarlier(line));
  return {
    typed: !!chatText(tab), prompts: prompts.length, files: tab.changes?.length ?? 0,
    pictures: prompts.reduce((sum, { line }) => sum + (line.text.match(PICTURE)?.length ?? 0), 0), running: runningBackground(tab),
  };
}
