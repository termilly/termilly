// Tests for when each terminal line arrived and its number (src/Termilly.Desktop/wwwroot/js/linetimes.js), on the
// bundled xterm.js: lines dropped off the top of the scrollback, a narrower or wider terminal and a cleared screen
// keep each line's number and time with its text.
// Run with: node --test tests/js/linetimes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LineTimes } from '../../src/Termilly.Desktop/wwwroot/js/linetimes.js';

const BUNDLE = new URL('../../src/Termilly.Desktop/wwwroot/lib/xterm.js', import.meta.url);
const COLS = 20;
const ROWS = 4;
const SCROLLBACK = 6;
const NARROW_COLS = 5;
const WIDE_COLS = 40;
const START_MS = 1000;
const LATER_MS = 5000;

/** A terminal loaded without a browser, the tracker on it and a clock the test moves. */
function terminal({ scrollback = SCROLLBACK } = {}) {
  const module = { exports: {} };
  // The bundle is UMD: given a CommonJS module, it puts Terminal on module.exports.
  new Function('module', 'exports', readFileSync(BUNDLE, 'utf8'))(module, module.exports);
  const term = new module.exports.Terminal({ cols: COLS, rows: ROWS, scrollback, allowProposedApi: true, reflowCursorLine: true }); // as terminals.js has it
  const clock = { ms: START_MS };
  const times = new LineTimes(term, () => clock.ms);
  return { term, clock, times };
}

/**
 * Writes and waits until xterm has told its listeners the output is parsed (it does so after the write's callback).
 * @param {any} term
 * @param {string} data
 */
const write = (term, data) => new Promise(resolve => term.write(data, () => queueMicrotask(resolve)));

/** "line 7" lines from..to, one per row, the cursor left on the last. */
const lines = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `line ${from + i}`).join('\r\n');

/**
 * Each row's text and the number given to it ('' and null past the cursor).
 * @param {any} term
 * @param {LineTimes} times
 */
function rows(term, times) {
  const buffer = term.buffer.normal;
  const end = buffer.baseY + buffer.cursorY;
  return Array.from({ length: end + 1 }, (_, row) => ({ text: buffer.getLine(row).translateToString(true), number: times.lineAt(row)?.number ?? null }));
}

/** Every "line N" row carries number N. */
function assertNumbersMatchText(term, times) {
  for (const { text, number } of rows(term, times)) {
    const m = /^line (\d+)/.exec(text);
    if (m) assert.equal(number, Number(m[1]), `row "${text}"`);
  }
}

test('lines are numbered in the order they arrive, with the time they came', async () => {
  const { term, clock, times } = terminal();
  await write(term, `${lines(1, 2)}\r\n`);
  clock.ms = LATER_MS;
  await write(term, 'line 3');
  assert.deepEqual(rows(term, times).map(r => r.number), [1, 2, 3]);
  assert.deepEqual([0, 1, 2].map(row => times.lineAt(row)?.at), [START_MS, START_MS, LATER_MS]);
});

test('a line too long for the terminal is one line: the rows it wraps onto get no number', async () => {
  const { term, times } = terminal();
  await write(term, `line 1\r\n${'x'.repeat(COLS + 1)}\r\nline 3`);
  assert.deepEqual(rows(term, times).map(r => r.number), [1, 2, null, 3]);
});

test('lines dropped off the top of the scrollback keep the rest numbered from the start', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 9));
  await write(term, `\r\n${lines(10, 25)}`);
  assert.equal(rows(term, times)[0].text, 'line 16'); // only SCROLLBACK + ROWS rows are kept
  assertNumbersMatchText(term, times);
});

test('a narrower or wider terminal keeps each line its number', async () => {
  const { term, times } = terminal({ scrollback: 100 });
  await write(term, lines(1, 12));
  term.resize(NARROW_COLS, ROWS);
  assertNumbersMatchText(term, times);
  await write(term, `\r\n${lines(13, 14)}`);
  term.resize(WIDE_COLS, ROWS);
  assertNumbersMatchText(term, times);
  assert.equal(rows(term, times).at(-1).number, 14);
});

test('a narrower terminal with a full scrollback drops the top lines and keeps the rest numbered', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 30));
  term.resize(NARROW_COLS, ROWS);
  await write(term, `\r\n${lines(31, 32)}`);
  assertNumbersMatchText(term, times);
  assert.equal(rows(term, times).at(-2).number, 32);
});

test('a cleared screen counts on, with new times for what comes after', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 3));
  clock.ms = LATER_MS;
  await write(term, '\x1b[H\x1b[2J\x1b[3Jline 4\r\nline 5');
  const shown = rows(term, times);
  assert.deepEqual(shown.map(r => r.number), [4, 5]);
  assert.equal(times.lineAt(0)?.at, LATER_MS);
});

test('nothing is counted while a full-screen program has the screen', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 2));
  await write(term, `\x1b[?1049h${lines(100, 110)}\x1b[?1049l`);
  await write(term, '\r\nline 3');
  assertNumbersMatchText(term, times);
});
