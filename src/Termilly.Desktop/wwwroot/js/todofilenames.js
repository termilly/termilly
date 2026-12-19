// @ts-check
// What a To do task's attached files are called, and where their names go in its description: `[name.png]` is a mention
// that opens the file. No page or host here (js/todofiles.js attaches them), so it's tested on its own.

/** More pasted lines than this become a file: a description is read, a log is looked into. */
export const LONG_PASTE_LINES = 20;
/** What text attached with no file of its own is called. */
export const TEXT_FILE = Object.freeze({ pasted: 'pasted.txt', output: 'output.txt' });
/** The pictures the page can show (BackgroundPictures.cs Types); others are files. */
const PICTURE = /\.(?:png|jpe?g|webp|gif|bmp)$/i;
/** A copied picture's name in every browser: it says nothing. */
const COPIED_PICTURE = /^image(\.\w+)$/i;
const EXTENSION = /(?<=.)\.\w{1,10}$/;
/** The longest title made from a terminal's output. */
const MAX_TITLE_CHARS = 120;
/** What a line of output starts with that isn't its words: bullets, ticks and crosses, prompts, quotes. */
const LINE_MARKS = /^[^\p{L}\p{N}/\\~.([{<"'`]+/u;
const WORD = /[\p{L}\p{N}]/u;

/** @param {string} name */
export const isPicture = name => PICTURE.test(name);

/** @param {string} name */
export const pastedName = name => name.replace(COPIED_PICTURE, 'screenshot$1');

/**
 * The files a paste is about: none when it's text. Copying words (from a table, a document) often brings a picture of them
 * along; a file that was copied itself has its own name.
 * @template {{ name: string }} T
 * @param {T[]} files
 * @param {string} text
 * @returns {T[]}
 */
export const pastedFiles = (files, text) => (text && files.every(file => COPIED_PICTURE.test(file.name)) ? [] : files);

/** @param {string} text */
export const lineCount = text => text.replace(/\r?\n$/, '').split('\n').length;

/** @param {string} text */
export const isLongPaste = text => lineCount(text) > LONG_PASTE_LINES;

/** @param {number} count */
export const filesWord = count => `${count} file${count === 1 ? '' : 's'}`;

/** A file's name as a description mentions it. @param {string} name */
export const mention = name => `[${name}]`;

/**
 * A description with files mentioned where the caret is (over what's selected), and where the caret goes.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @param {string[]} names
 * @returns {{ text: string, caret: number }}
 */
export function withMentions(text, start, end, names) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const put = `${before && !/\s$/.test(before) ? ' ' : ''}${names.map(mention).join(' ')}${/^\S/.test(after) ? ' ' : ''}`;
  return { text: before + put + after, caret: before.length + put.length };
}

/**
 * A description whose mentions of a file are plain words, as the file is gone.
 * @param {string | undefined} details
 * @param {string} name
 */
export const withoutMention = (details, name) => details?.replaceAll(mention(name), name);

/** A text that fits, cut with an ellipsis when it's longer. @param {string} text @param {number} max */
export const cutShort = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** A new task's title from the file it's made for. @param {string} name */
export const titleOfFile = name => name.replace(EXTENSION, '');

/**
 * A new task's title from a terminal's output: its first line with a word in it, without the marks before it.
 * @param {string} text
 */
export function titleOfOutput(text) {
  const line = text.split('\n').map(l => l.trim()).find(l => WORD.test(l)) ?? '';
  return cutShort(line.replace(LINE_MARKS, ''), MAX_TITLE_CHARS);
}
