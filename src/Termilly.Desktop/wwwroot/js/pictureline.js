// @ts-check
// The pictures in an agent's input line, as Claude Code and Codex both show them ("[Image #2]"; Copilot's are
// turned into the same, numberedPictures), for the Chat view's prompt box (js/compactpictures.js). The pictures themselves stay in that line, the only place that holds them; these
// are the keys that move about it. Each picture is one step for the agent's caret (Left, Right, Backspace), whatever
// its width, and so is every other character, a line break too. Pure: the line as the screen shows it in, keys out.
// The screen drops the spaces at the line's end (Codex puts one after each picture), so the keys count from its start,
// where nothing is dropped, and Right past its end covers them.

/** How both agents show a picture in their input line, and its number. */
const PICTURE = /\[Image #(\d+)\]/g;
/** How Copilot shows one: by its file's name, which a narrow terminal may break after "[image:". */
const NAMED_PICTURE = /\[image:\s+[^\]\n]+\.(?:png|jpe?g|gif|webp|bmp)(?: \(\d+\))?\]/gi;
/** A long paste Claude Code folds into one mark: its steps can't be counted from the screen. */
const FOLDED_PASTE = /\[Pasted/i;
/** The keys as a terminal sends them. */
export const KEYS = Object.freeze({ left: '\x1b[D', right: '\x1b[C', backspace: '\x7f' });
/** Rights or Lefts past what's counted: at the line's end or start they do nothing, and a miscount is covered. */
const SLACK = 2;

/**
 * @typedef {{ picture: number } | { char: string }} Step one step of the agent's caret: a picture, or a character
 * @typedef {{ keys: string } | { text: string }} Part keys to send as they are, or text to type
 */

/**
 * Whether a step is a picture, and which.
 * @param {Step} step
 * @param {number} [picture] its number, if it must be that one
 * @returns {step is { picture: number }}
 */
const isPicture = (step, picture) => 'picture' in step && (picture === undefined || step.picture === picture);

/**
 * The line's steps, in order.
 * @param {string} line
 * @returns {Step[]}
 */
function stepsOf(line) {
  /** @type {Step[]} */
  const steps = [];
  let from = 0;
  for (const m of line.matchAll(PICTURE)) {
    for (const char of line.slice(from, m.index)) steps.push({ char });
    steps.push({ picture: Number(m[1]) });
    from = m.index + m[0].length;
  }
  for (const char of line.slice(from)) steps.push({ char });
  return steps;
}

/**
 * The numbers of the line's pictures, in order.
 * @param {string} line
 */
export const picturesOf = line => [...line.matchAll(PICTURE)].map(m => Number(m[1]));

/**
 * The line with every agent's pictures shown one way, "[Image #N]": Copilot's, which it names by file, get their place
 * among them as their number, so they count as Codex's do (a removed one moves the later ones down).
 * @param {string} line
 */
export function numberedPictures(line) {
  let n = 0;
  return line.replace(NAMED_PICTURE, () => markOf(++n));
}

/** Whether the agent in a terminal now names its pictures by file. @type {WeakMap<object, () => boolean>} */
const naming = new WeakMap();

/**
 * Says how a terminal's agent names its pictures: only Copilot's line has them by file, in another's such words are the user's.
 * @param {object} term xterm's Terminal
 * @param {() => boolean} byFile asked each time its line is read
 */
export const wirePictureNames = (term, byFile) => void naming.set(term, byFile);

/** A terminal's input line with its agent's pictures as "[Image #N]". @param {object} term @param {string} line */
export const lineWithPictures = (term, line) => (naming.get(term)?.() ? numberedPictures(line) : line);

/**
 * Whether the line holds pictures and nothing else but spaces (Codex puts one after each).
 * @param {string} line
 */
export const onlyPictures = line => picturesOf(line).length > 0 && !line.replace(PICTURE, '').trim();

/** How the line, and the prompt box's text, name a picture. @param {number} picture its number */
export const markOf = picture => `[Image #${picture}]`;

/**
 * The line's words for the prompt box: the pictures before them leave no mark, a picture between or after them keeps
 * its "[Image #N]" there, so the sentence still reads.
 * @param {string} line
 */
export const wordsOf = line => line.replace(/^(?:\s*\[Image #\d+\])+/, '').trim();

/**
 * The line's words for the prompt box and the keys that clear them from the line, leaving its pictures; null when
 * there are no words, or the line can't be counted.
 * @param {string} line
 */
export function takenWords(line) {
  const text = wordsOf(line);
  const clear = clearWordsKeys(line);
  return text && clear ? { text, clear } : null;
}

/**
 * The keys that delete the line's words and leave its pictures: from its start, Right over a picture, Right and
 * Backspace over anything else; then to its end, where the box's text goes later. Null when the line can't be counted.
 * @param {string} line
 */
export function clearWordsKeys(line) {
  if (FOLDED_PASTE.test(line)) return null;
  const steps = stepsOf(line);
  const over = steps.map(step => (isPicture(step) ? KEYS.right : KEYS.right + KEYS.backspace)).join('');
  return KEYS.left.repeat(steps.length + SLACK) + over + KEYS.right.repeat(picturesOf(line).length + SLACK);
}

/**
 * The keys that remove one picture: to the line's start, Right past it, Backspace. Null when it isn't
 * in the line, or the line can't be counted.
 * @param {string} line
 * @param {number} picture its number
 */
export function removeKeys(line, picture) {
  if (FOLDED_PASTE.test(line)) return null;
  const steps = stepsOf(line);
  const at = steps.findIndex(step => isPicture(step, picture));
  if (at < 0) return null;
  return KEYS.left.repeat(steps.length + SLACK) + KEYS.right.repeat(at + 1) + KEYS.backspace;
}

/**
 * The keys that remove some of the line's pictures, and nothing else: the last one first, so the steps before the others
 * stay as counted. Null when one isn't in the line, or the line can't be counted.
 * @param {string} line
 * @param {number[]} pictures their numbers
 */
export function removeAllKeys(line, pictures) {
  const order = picturesOf(line).filter(n => pictures.includes(n)).reverse();
  const keys = order.map(n => removeKeys(line, n));
  return order.length < pictures.length || keys.includes(null) ? null : keys.join('');
}

/**
 * Text whose marks name pictures by their numbers in another agent's line.
 * @param {string} text
 * @param {ReadonlyMap<number, number>} numbers the new ones, by the ones in the text
 */
export const renumbered = (text, numbers) => text.replace(PICTURE, (whole, n) => {
  const now = numbers.get(Number(n));
  return now === undefined ? whole : markOf(now);
});

/**
 * Where each of the text's marks is in it and which of the line's steps is its picture; none unless every mark names a
 * picture in the line, in the line's order.
 * @param {Step[]} steps
 * @param {string} text
 */
function marksOf(steps, text) {
  const marks = [...text.matchAll(PICTURE)].map(m => ({
    from: m.index, to: m.index + m[0].length,
    at: steps.findIndex(step => isPicture(step, Number(m[1]))),
  }));
  const inOrder = marks.every((mark, i) => mark.at >= 0 && (i === 0 || mark.at > marks[i - 1].at));
  return inOrder ? marks : [];
}

/**
 * The parts that type the prompt box's text into a line holding pictures, before its Enter: the words before a mark
 * go just before its picture; the rest, and all of a text without marks, after the pictures. Ends at the line's end.
 * @param {string} line
 * @param {string} text
 * @param {boolean} [placed] whether the words may go by the marks: only when the line's steps are known (one row)
 * @param {boolean} [spaced] whether the agent puts a space after each picture itself (Codex); else words typed right
 *   after a picture get one, so they don't run into its mark
 * @returns {Part[]}
 */
export function sendParts(line, text, placed = true, spaced = false) {
  const steps = stepsOf(line);
  const marks = placed ? marksOf(steps, text) : [];
  /** @type {Part[]} */
  const parts = [];
  /** @param {string} keys */
  const keys = keys => { if (keys) parts.push({ keys }); };
  /**
   * @param {string} words
   * @param {Step | undefined} before the step just before the caret
   */
  const type = (words, before) => {
    const gap = !spaced && before && isPicture(before) && /^\S/.test(words) ? ' ' : '';
    if (words) parts.push({ text: gap + words });
  };
  if (!marks.length) {
    keys(KEYS.right.repeat(steps.length + SLACK));
    type(text, steps.at(-1));
    return parts;
  }
  keys(KEYS.left.repeat(steps.length + SLACK));
  let at = 0;
  let from = 0;
  for (const mark of marks) {
    keys(KEYS.right.repeat(mark.at - at));
    type(text.slice(from, mark.from), steps[mark.at - 1]);
    keys(KEYS.right);
    at = mark.at + 1;
    from = mark.to;
  }
  keys(KEYS.right.repeat(steps.length - at + SLACK));
  type(text.slice(from), steps.at(-1));
  return parts;
}

/**
 * The prompt box's text once a picture is removed: without its mark, and, for an agent that numbers its pictures
 * again (Codex), with the later ones' marks one number down.
 * @param {string} text
 * @param {number} picture its number
 * @param {boolean} renumbers
 */
export function withoutPicture(text, picture, renumbers) {
  const mark = new RegExp(` ?\\[Image #${picture}\\]`, 'g');
  const left = text.replace(mark, '');
  return renumbers ? left.replace(PICTURE, (whole, n) => (Number(n) > picture ? `[Image #${Number(n) - 1}]` : whole)) : left;
}
