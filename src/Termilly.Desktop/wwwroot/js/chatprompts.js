// @ts-check
// The user's own prompts in a chat (js/compact.js): the prompt box's Up and Down go through them, and in Focus they're
// listed beside the chat (js/focuschat.js). Pure: lines in, prompts out.

import { COMPACT_KIND } from './constants.js';
import { isSettingCommand } from './settingturns.js';
import { isBrief } from './handoverrules.js';

/** @typedef {import('./compactlines.js').CompactLine} CompactLine */
/** A prompt, and which of the prompts the feed shows it is. @typedef {{ line: CompactLine, at: number }} OwnPrompt */

/**
 * The prompts the user wrote, oldest first: not the setting commands, which the feed leaves out, nor what Termilly typed
 * into the agent (a worker's report, a team member's note, what it was handed over), which the feed shows.
 * @param {CompactLine[]} lines
 * @param {(text: string) => boolean} byTermilly
 * @returns {OwnPrompt[]}
 */
export const ownPrompts = (lines, byTermilly) => lines
  .filter(line => line.kind === COMPACT_KIND.prompt && !isSettingCommand(line.text))
  .map((line, at) => ({ line, at }))
  .filter(prompt => !byTermilly(prompt.line.text) && !isBrief(prompt.line.text));
