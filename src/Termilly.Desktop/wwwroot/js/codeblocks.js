// @ts-check
// The code blocks in an agent's reply (between ``` or ~~~ lines): where each is, its lines, and what it's written in.
// Pure: text in, blocks out. js/codehtml.js draws them.

import { languageNamed } from './highlight.js';

/** A code block's first line: three or more backticks or tildes, then its language. Backticks after the marks are code in a sentence. */
const OPENS = /^( {0,3})(`{3,}(?=[^`]*$)|~{3,})\s*([^\s`{]*)/;
/** A block's last line has its marks and nothing else. */
const CLOSES = /^ {0,3}(`{3,}|~{3,})\s*$/;

/** What a block in a shell's language is written for. */
export const SCRIPT_KIND = Object.freeze({ powerShell: 'powershell', posix: 'posix', cmd: 'cmd' });
/** Shells by highlight.js's name for their language. @type {Readonly<Record<string, string>>} */
const KIND_OF = Object.freeze({ PowerShell: SCRIPT_KIND.powerShell, Bash: SCRIPT_KIND.posix, 'Batch file (DOS)': SCRIPT_KIND.cmd });
/** Languages by another name than highlight.js's. @type {Readonly<Record<string, string>>} */
const SHORTER = Object.freeze({ 'Batch file (DOS)': 'Batch', 'HTML, XML': 'XML' });
/** A block without a language, or with one that isn't known. */
const PLAIN = 'Text';
/** From this many lines on a block shows folded, and can stand beside the chat. */
export const LONG_LINES = 15;

/**
 * A code block of a reply: where it is (from its first mark to its last), its lines without the block's own indent and
 * where each starts in the reply, highlight.js's language (null: plain), the language's name, and the shell it's for.
 * @typedef {{ from: number, to: number, lines: string[], at: number[], language: string | null, name: string, shell: string | null }} CodeBlock
 */

/**
 * The marks of the code block that's open after a line of a reply, or none. A block is closed by its own marks, as many
 * or more: a shorter run inside it is its text.
 * @param {string} line
 * @param {string} fence the marks of the one open before it, or none
 */
export function fenceAfter(line, fence) {
  if (!fence) return OPENS.exec(line)?.[2] ?? '';
  return CLOSES.exec(line)?.[1].startsWith(fence) ? '' : fence;
}

/** @param {string} info what follows the opening marks @returns {Pick<CodeBlock, 'language' | 'name' | 'shell'>} */
function writtenIn(info) {
  const known = languageNamed(info);
  if (!known) return { language: null, name: PLAIN, shell: null };
  return { language: known.language, name: SHORTER[known.name] ?? known.name, shell: KIND_OF[known.name] ?? null };
}

/**
 * The code blocks of a reply. One still open at its end (a reply cut short) goes to there; one without a line is none.
 * @param {string} text
 * @returns {CodeBlock[]}
 */
export function blocksIn(text) {
  /** @type {CodeBlock[]} */
  const blocks = [];
  /** @type {CodeBlock | null} */
  let block = null;
  let fence = '', indent = 0, start = 0;
  for (const line of text.split('\n')) {
    const open = fence;
    fence = fenceAfter(line, fence);
    if (!open && fence) {
      const [, before, , info] = /** @type {RegExpExecArray} */ (OPENS.exec(line));
      indent = before.length;
      block = { from: start, to: text.length, lines: [], at: [], ...writtenIn(info) };
      blocks.push(block);
    } else if (block && fence) {
      const own = Math.min(indent, line.length - line.trimStart().length);
      block.lines.push(line.slice(own).replace(/\r$/, ''));
      block.at.push(start + own);
    } else if (block && open) {
      block.to = start + line.length;
      block = null;
    }
    start += line.length + 1;
  }
  return blocks.filter(b => b.lines.some(line => line.trim()));
}

/** A block's text, as it's copied and run. @param {{ lines: string[] }} block */
export const codeText = block => block.lines.join('\n');
/** Whether it's one line: a command, or a value. @param {{ lines: string[] }} block */
export const isOneLine = block => block.lines.length === 1;
/** @param {{ lines: string[] }} block */
export const isLong = block => block.lines.length >= LONG_LINES;
/** What a block is called: a shell's lines are a script. @param {Pick<CodeBlock, 'name' | 'shell' | 'lines'>} block */
export const titleOf = block => (block.shell && !isOneLine(block) ? `${block.name} script` : block.name);
