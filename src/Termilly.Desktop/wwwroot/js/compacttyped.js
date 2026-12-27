// @ts-check
// The keys typed into an agent's terminal since its last Enter, for the compact view (js/compact.js): what they spell
// is the prompt waiting in the agent's input line, exactly, where the screen can't tell a line break from a wrap. Only
// as long as nothing was typed that moves or edits elsewhere (an arrow, Esc, Tab): then it's unknown, until the next
// Enter.

/** Enter, as a terminal sends it. */
const ENTER = '\r';
/** A new line in the input: Alt+Enter, Ctrl+J. */
const NEW_LINES = Object.freeze(['\x1b\r', '\n']);
/** Backspace, as terminals send it. */
const BACKSPACES = Object.freeze(['\x7f', '\b']);
/** Bracketed paste around what's pasted, and the line ends in it. */
const PASTE = /^\x1b\[200~([\s\S]*)\x1b\[201~$/;
const LINE_ENDS = /\r\n?/g;
/** A key that types itself: no control character in it. */
const PRINTABLE = /^[^\x00-\x1f\x7f]+$/;
/** Whitespace, which the screen shows differently (wraps, row ends). */
const SPACES = /\s+/g;

/**
 * @typedef {{ from: number, to: number }} Paste where a paste sits in the draft
 * @typedef {{ draft: string | null, pastes: Paste[], enteredAt: number, typedAt: number, dispose: () => void }} TypedKeys
 *   draft: what the keys since the last Enter spell, or null once a key made it unknown; pastes: where the pastes in
 *   it sit, in order; enteredAt: when Enter was last typed (ms since the epoch), 0 if never; typedAt: the same for any key
 */

/**
 * Follows the keys typed into a terminal.
 * @param {any} term xterm's Terminal
 * @param {() => number} now the clock
 * @param {(data: string) => boolean} isReply whether data from xterm is its answer to the console (focus, cursor
 *   position), which isn't typing
 * @returns {TypedKeys}
 */
export function followKeys(term, now, isReply) {
  /** @type {TypedKeys} */
  const keys = { draft: '', pastes: [], enteredAt: 0, typedAt: 0, dispose: () => listener.dispose() };
  const listener = term.onData((/** @type {string} */ data) => {
    if (isReply(data)) return;
    keys.typedAt = now();
    if (data === ENTER) {
      forgetDraft(keys);
      keys.enteredAt = now();
    } else if (keys.draft !== null) {
      const before = keys.draft;
      // Into a paste the agent may have folded, a Backspace can take the whole fold.
      const last = keys.pastes.at(-1);
      const intoPaste = !!last && BACKSPACES.includes(data) && before.length <= last.to;
      const after = intoPaste ? null : typed(before, data);
      if (after !== null && PASTE.test(data)) pastedInto(keys, before, after);
      else keys.draft = after;
    }
  });
  return keys;
}

/**
 * The draft is now `after`: `before` with a paste at its end.
 * @param {TypedKeys} keys
 * @param {string} before
 * @param {string} after
 */
function pastedInto(keys, before, after) {
  keys.draft = after;
  keys.pastes.push({ from: before.length, to: after.length });
}

/**
 * The draft after one key (or one paste), or null when the key makes it unknown.
 * @param {string} draft
 * @param {string} data
 */
function typed(draft, data) {
  const paste = PASTE.exec(data);
  if (paste) return draft + paste[1].replace(LINE_ENDS, '\n');
  if (NEW_LINES.includes(data)) return `${draft}\n`;
  if (BACKSPACES.includes(data)) return [...draft].slice(0, -1).join(''); // a whole character, an emoji too
  return PRINTABLE.test(data) ? draft + data : null;
}

/**
 * The keys' draft when it's what the screen shows (but for how a run of whitespace shows), so the exact text; else
 * the screen's.
 * @param {TypedKeys | undefined} keys
 * @param {string} screen the text read off the screen
 */
export function exactText(keys, screen) {
  return keys?.draft && shownAs(keys.draft, keys.pastes, screen) ? keys.draft : screen;
}

/** How Claude Code shows a long paste in its input line, in place of its text. */
const FOLDED_PASTE = /\[Pasted text #\d+(?: \+\d+ lines?)?\]/;

/**
 * Whether the screen shows the draft: the same words, or with some of its pastes each folded whole into a
 * placeholder. Tries each paste for each fold, in order, remembering what failed, so it's quick however many there are.
 * @param {string} draft
 * @param {Paste[]} pastes
 * @param {string} screen
 */
function shownAs(draft, pastes, screen) {
  const parts = screen.split(FOLDED_PASTE);
  const failed = new Set();
  /** Whether the screen's parts from `part` on show the draft from `from` on. @type {(part: number, from: number) => boolean} */
  const showsFrom = (part, from) => {
    if (part === parts.length - 1) return spaced(draft.slice(from), true) === spaced(parts[part], true);
    const key = `${part}/${from}`;
    if (failed.has(key)) return false;
    const found = pastes.some(p => p.from >= from && spaced(draft.slice(from, p.from)) === spaced(parts[part]) && showsFrom(part + 1, p.to));
    if (!found) failed.add(key);
    return found;
  };
  return showsFrom(0, 0);
}

/**
 * A text with each run of whitespace as one space; at the input's end, none (the screen shows no spaces there).
 * @param {string} text
 * @param {boolean} [atEnd]
 */
const spaced = (text, atEnd = false) => {
  const one = text.replace(SPACES, ' ');
  return atEnd ? one.trimEnd() : one;
};

/**
 * Whether the view puts this text in the input line as a paste (js/compact.js), not as keys: a line break typed would
 * send it.
 * @param {string} text
 */
export const goesAsPaste = text => text.includes('\n');

/**
 * Forgets the draft: the input line was cleared by other means than keys (the compact view moved it to its box).
 * @param {TypedKeys | undefined} keys
 */
export function forgetDraft(keys) {
  if (!keys) return;
  keys.draft = '';
  keys.pastes = [];
}

/**
 * The input line got text by other means than keys (the compact view gave it its box's): it's the draft, after an
 * empty one; after any other, the draft is unknown.
 * @param {TypedKeys | undefined} keys
 * @param {string} text
 */
export function addToDraft(keys, text) {
  if (!keys) return;
  if (keys.draft !== '') keys.draft = null;
  // Text of more than one line goes in as a paste, which the agent may fold.
  else if (goesAsPaste(text)) pastedInto(keys, '', text);
  else keys.draft = text;
}
