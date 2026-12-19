// @ts-check
// macOS's text keys in a terminal, as in VS Code's: Option+Left/Right a word, Cmd+Left/Right the line's start or end,
// Option+Backspace the word before the cursor and Cmd+Backspace the line before it. The shell gets the keys readline and
// zsh know for them, since what xterm sends for Option+arrows (ESC [1;3D) does nothing there. With Shift the arrows
// select instead (keyselect.js). Rules only, no imports, so the tests can load it on its own.

const KEY = Object.freeze({ left: 'ArrowLeft', right: 'ArrowRight', backspace: 'Backspace' });
const ESC = '\x1b';
/** What the shell gets: Emacs-style line editing, the default in bash, zsh and fish. */
const SENDS = Object.freeze({
  wordBack: `${ESC}b`, wordForward: `${ESC}f`, lineStart: '\x01', lineEnd: '\x05', deleteWord: `${ESC}\x7f`, deleteLine: '\x15',
});

/**
 * @typedef {{ key: string, ctrlKey: boolean, shiftKey: boolean, altKey: boolean, metaKey?: boolean }} KeyLike
 */

/**
 * What the shell gets for one of macOS's text keys, or null for any other key (Shift, Ctrl or both Option and Cmd held
 * leave it to the others: selecting, moving between panes).
 * @param {KeyLike} e
 * @returns {string | null}
 */
export function macTextKey(e) {
  if (e.shiftKey || e.ctrlKey || !!e.metaKey === e.altKey) return null;
  const word = e.altKey;
  switch (e.key) {
    case KEY.left: return word ? SENDS.wordBack : SENDS.lineStart;
    case KEY.right: return word ? SENDS.wordForward : SENDS.lineEnd;
    case KEY.backspace: return word ? SENDS.deleteWord : SENDS.deleteLine;
    default: return null;
  }
}

/**
 * xterm's key hook for them: false when the key was one, which the shell got as if typed (broadcast with the rest).
 * @param {any} term xterm
 * @param {KeyboardEvent} e
 */
export function macTextKeyHook(term, e) {
  const data = macTextKey(e);
  if (data === null) return true;
  if (e.type === 'keydown') {
    e.preventDefault();
    term.input(data, true);
  }
  return false;
}
