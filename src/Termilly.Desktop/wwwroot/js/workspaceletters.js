// @ts-check
// The two letters that stand for each workspace in the collapsed sidebar (js/sidebar.js), taken from its name and told
// apart where names start alike. Nothing here touches the page, so it can be tested.

/** A name's words: at spaces and marks, and where a capital starts a new one (KidsTube). */
const WORDS = /[^\p{L}\p{N}\p{M}]+|(?<=\p{Ll})(?=\p{Lu})/u;
/** What a workspace with no name shows. */
const NO_NAME = '?';

/**
 * The letters a name can have, the best first: its first letter with its second word's, then with each one after it.
 * @param {string} name
 * @returns {string[]}
 */
function choicesOf(name) {
  const words = name.normalize().split(WORDS).filter(Boolean);
  // Only marks or an emoji: that itself.
  if (!words.length) return [[...name.trim()][0] ?? NO_NAME];
  const [first, ...rest] = [...words.join('')];
  const start = first.toUpperCase();
  const seconds = words.length > 1 ? [[...words[1]][0], ...rest] : rest;
  return seconds.length ? seconds.map(letter => start + letter.toLowerCase()) : [start];
}

/**
 * Each workspace's letters, in the order given: one whose letters are taken gets the next that aren't.
 * @param {string[]} names
 * @returns {string[]}
 */
export function workspaceLetters(names) {
  /** @type {Set<string>} */
  const taken = new Set();
  return names.map(name => {
    const choices = choicesOf(name);
    const letters = choices.find(c => !taken.has(c)) ?? choices[0];
    taken.add(letters);
    return letters;
  });
}
