// @ts-check
// What a click on the Chat view's "/" and "@" buttons types (js/compacttools.js), and how tall the saved prompts'
// menu may be over its button. Rules only, no page.

/** The two keys: a command starts the box's text, a file goes anywhere in it. */
export const BOX_KEY = Object.freeze({ command: '/', file: '@' });

/** The keys that send the box's text to a new worktree, as a shortcut (js/keymap.js). */
export const WORKTREE_KEYS = 'Ctrl+Enter';

/**
 * Whether an Enter sends the prompt to a new worktree, wherever the box's button says prompts go. Not with Alt: that's AltGr.
 * @param {{ key: string, ctrlKey: boolean, shiftKey: boolean, altKey: boolean, metaKey: boolean }} e
 */
export const asksWorktree = e => e.key === 'Enter' && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey;

/**
 * The box's text and caret once the key is typed for the user, or null when it has no use there: a command only
 * starts an empty box; a file's @ goes in at the caret, after a space when it would touch a word.
 * @param {string} text
 * @param {number} caret
 * @param {string} key one of BOX_KEY
 * @returns {{ text: string, caret: number } | null}
 */
export function typedKey(text, caret, key) {
  if (key === BOX_KEY.command) return text.trim() ? null : { text: key, caret: key.length };
  const before = text.slice(0, caret);
  const typed = (before && !/\s$/.test(before) ? ' ' : '') + key;
  return { text: before + typed + text.slice(caret), caret: before.length + typed.length };
}

/**
 * The most a menu over a button may be tall, so it ends above the button and starts inside the window.
 * @param {number} buttonTop the button's top in the window, in px
 * @param {number} edge how close a menu may come to the window's edge
 * @param {number} gap between the menu and the button
 */
export const roomAbove = (buttonTop, edge, gap) => Math.max(0, Math.floor(buttonTop - edge - gap));

/**
 * A picked file as the agent reads it after an @: from its folder when the file is in it, else the whole path.
 * @param {string} path
 * @param {string | null} folder the agent's folder
 */
export function mention(path, folder) {
  const slashed = path.replaceAll('\\', '/');
  const base = (folder ?? '').replaceAll('\\', '/').replace(/\/+$/, '');
  const inside = !!base && slashed.toLowerCase().startsWith(`${base.toLowerCase()}/`);
  return `@${inside ? slashed.slice(base.length + 1) : slashed}`;
}

/**
 * The box's text and caret with the picked files named at the caret, a space after each.
 * @param {string} text
 * @param {number} caret
 * @param {string[]} mentions
 */
export function withMentions(text, caret, mentions) {
  const before = text.slice(0, caret);
  const typed = (before && !/\s$/.test(before) ? ' ' : '') + mentions.map(m => `${m} `).join('');
  return { text: before + typed + text.slice(caret), caret: before.length + typed.length };
}
