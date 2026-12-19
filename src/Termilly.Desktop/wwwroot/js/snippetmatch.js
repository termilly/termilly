// @ts-check
// `snippet:` at a prompt: what has to be typed to start it, and which snippets match what follows. No imports, so
// the tests can load it on its own; snippetprompt.js does the typing and the popup.

/** Typed at an empty prompt, this starts picking a snippet (any case). */
export const SNIPPET_PREFIX = 'snippet:';

/**
 * Whether `typed` could still become the prefix: it's the start of it, or all of it.
 * @param {string} typed
 */
export const startsPrefix = typed => !!typed && SNIPPET_PREFIX.startsWith(typed.toLowerCase());

/**
 * Whether `typed` is the whole prefix and maybe a name after it.
 * @param {string} typed
 */
export const hasPrefix = typed => typed.toLowerCase().startsWith(SNIPPET_PREFIX);

/**
 * The snippets whose name matches `query`: an exact name first, then names that start with it, then names that
 * contain it, each group in the order given (the workspace's snippets come before the global ones). An empty query
 * matches every snippet.
 * @template {{ name: string }} T
 * @param {T[]} snippets
 * @param {string} query
 * @returns {T[]}
 */
export function matchSnippets(snippets, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [...snippets];
  /** @param {T} s */
  const rank = s => {
    const name = s.name.toLowerCase();
    if (name === q) return 0;
    if (name.startsWith(q)) return 1;
    return name.includes(q) ? 2 : -1;
  };
  return snippets.map(s => ({ s, r: rank(s) })).filter(x => x.r >= 0).sort((a, b) => a.r - b.r).map(x => x.s);
}

/**
 * The row Up or Down picks in the list: the matches, then Manage snippets after them, going round.
 * @param {number} index the row picked now
 * @param {number} matchCount how many matches the list shows
 * @param {boolean} down
 */
export const stepPick = (index, matchCount, down) => (index + (down ? 1 : -1) + matchCount + 1) % (matchCount + 1);

/**
 * Whether the picked row is Manage snippets, the one after the matches.
 * @param {number} index
 * @param {number} matchCount
 */
export const isManagePick = (index, matchCount) => index === matchCount;

/**
 * The row picked once Backspace has changed the matches: Manage snippets stays picked if it was picked over matches;
 * with no match it was the only row, not a pick, so the first match comes back picked. Any other row stays.
 * @param {number} index the row picked before
 * @param {number} countBefore how many matches were shown before
 * @param {number} countAfter how many are shown now
 */
export const pickAfterBackspace = (index, countBefore, countAfter) =>
  (countBefore > 0 && isManagePick(index, countBefore) ? countAfter : index);
