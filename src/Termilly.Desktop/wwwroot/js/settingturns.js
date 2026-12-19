// @ts-check
// The agents' commands that change a setting the status bar shows (the model, the effort): the model picker types them,
// so the Chat view leaves their turns out (the command and what the agent said to it), and the prompt history too.

import { COMPACT_KIND } from './constants.js';

/** @typedef {import('./protocol.js').Host_compactLines['lines'][number]} CompactLine */

/** The commands, as the feed keeps them: Claude Code keeps only a slash command's name. */
const SETTING_COMMANDS = new Set(['/model', '/effort']);

/** Whether a prompt is one of the setting commands, with or without what follows it. @param {string} text */
export const isSettingCommand = text => SETTING_COMMANDS.has(text.trim().split(/\s/, 1)[0]);

/**
 * The lines without the setting commands' turns: each such prompt and the lines after it, up to the next prompt.
 * @template {CompactLine} T
 * @param {T[]} lines
 * @returns {T[]}
 */
export function withoutSettingTurns(lines) {
  let hiding = false;
  return lines.filter(line => {
    if (line.kind === COMPACT_KIND.prompt) hiding = isSettingCommand(line.text);
    return !hiding;
  });
}
