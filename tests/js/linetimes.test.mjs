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

test('a cleared screen with its scrollback kept counts on, with new times for what comes after', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 3));
  clock.ms = LATER_MS;
  await write(term, '\x1b[H\x1b[2Jline 4\r\nline 5');
  const shown = rows(term, times);
  assert.deepEqual(shown.map(r => r.number).filter(n => n !== null), [4, 5]);
  assert.equal(times.lineAt(term.buffer.normal.baseY)?.at, LATER_MS);
});

test('clear or cls (the screen and the scrollback wiped) starts the count again at 1', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 9));
  clock.ms = LATER_MS;
  await write(term, '\x1b[H\x1b[2J\x1b[3J\x1b[1;1Hafter\r\nnext'); // what cmd's cls and PowerShell's Clear-Host send
  assert.deepEqual(allNumbers(term, times).slice(0, 2), [1, 2]);
  assert.equal(times.lineAt(0)?.at, LATER_MS);
  await write(term, '\r\nthird');
  assert.equal(times.lineAt(2)?.number, 3);
});

test('a cleared screen keeps the lines in the scrollback their numbers and times, and counts on', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 9));
  clock.ms = LATER_MS;
  await write(term, '\x1b[H\x1b[2Jafter');
  const kept = term.buffer.normal.baseY;
  assert.ok(kept > 0);
  assertNumbersMatchText(term, times);
  assert.equal(times.lineAt(0)?.at, START_MS);
  assert.equal(times.lineAt(kept)?.number, 10);
});

test('after a clear, rows placed by moving the cursor (no line feeds) are numbered in order', async () => {
  const cleared = terminal();
  await write(cleared.term, lines(1, 3));
  await write(cleared.term, '\x1b[H\x1b[2Jfirst\x1b[2;1Hsecond');
  assert.deepEqual(allNumbers(cleared.term, cleared.times).slice(0, 2), [4, 5]);
  const wiped = terminal();
  await write(wiped.term, lines(1, 3));
  await write(wiped.term, '\x1b[H\x1b[2J\x1b[3Jfirst\x1b[2;1Hsecond');
  assert.deepEqual(allNumbers(wiped.term, wiped.times).slice(0, 2), [1, 2]);
  const apart = terminal();
  await write(apart.term, lines(1, 3));
  await write(apart.term, '\x1b[H\x1b[2J\x1b[3J');
  await write(apart.term, 'first\x1b[2;1Hsecond');
  assert.deepEqual(allNumbers(apart.term, apart.times).slice(0, 2), [1, 2]);
});

test('a clear sent alone, the cursor along a line, numbers no blank row', async () => {
  const { term, times } = terminal();
  await write(term, `${lines(1, 3)}\r\nprompt> `);
  await write(term, '\x1b[2J');
  await write(term, '\x1b[Hline 5');
  assertNumbersMatchText(term, times);
  assert.deepEqual(allNumbers(term, times).filter(n => n !== null), [5]);
});

test('after clear, a jump down and more lines than the buffer holds are numbered by their line feeds', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 3));
  await write(term, `\x1b[H\x1b[2J\x1b[3J\x1b[4;1H${lines(1, 9)}`);
  assertNumbersMatchText(term, times);
});

test('a line written between a scrollback erase and a later screen clear keeps the count going', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 2));
  await write(term, '\x1b[3J');
  await write(term, '\r\nline 3');
  await write(term, '\x1b[H\x1b[2Jline 4');
  assertNumbersMatchText(term, times);
});

test('a clear sent alone, then more lines than the buffer holds, counts on from the last line', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 2));
  await write(term, '\x1b[2J');
  await write(term, `\x1b[H${lines(3, 17)}`);
  assertNumbersMatchText(term, times);
});

test('the cursor moved along an empty row just before a clear marks no line', async () => {
  const { term, times } = terminal();
  await write(term, 'line 1');
  await write(term, '\x1b[4;10H\x1b[2J\x1b[Hline 2');
  assertNumbersMatchText(term, times);
});

test('erasing down from the top-left corner (tmux and screen clear so) is a cleared screen too', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 9));
  clock.ms = LATER_MS;
  await write(term, '\x1b[H\x1b[Jafter');
  assertNumbersMatchText(term, times);
  assert.equal(times.lineAt(0)?.at, START_MS);
  assert.equal(times.lineAt(term.buffer.normal.baseY)?.number, 10);
});

test('the scrollback wiped in a write of its own, then the screen, starts the count again', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 9));
  await write(term, '\x1b[3J');
  await write(term, '\x1b[H\x1b[2Jafter');
  assert.equal(times.lineAt(0)?.number, 1);
});

test('lines that filled the scrollback again between the two keep the count going', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 9));
  await write(term, `\x1b[3J\r\n${lines(10, 20)}\x1b[H\x1b[2Jafter`);
  assertNumbersMatchText(term, times);
  assert.equal(times.lineAt(term.buffer.normal.baseY)?.number, 21);
});

test('more output after clear than the scrollback holds is numbered from 1 by its line feeds', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 5));
  await write(term, `\x1b[H\x1b[2J\x1b[3J${lines(1, 25)}`);
  assertNumbersMatchText(term, times);
});

test('erasing the scrollback, then more output at once, keeps the lines still shown their numbers and times', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 9));
  clock.ms = LATER_MS;
  await write(term, `\x1b[3J\r\n${lines(10, 16)}`);
  assertNumbersMatchText(term, times);
  const row = rows(term, times).findIndex(r => r.text === 'line 9');
  assert.ok(row >= 0);
  assert.equal(times.lineAt(row)?.at, START_MS);
});

test('erasing the scrollback under the start of a long line counts the next line on from it', async () => {
  const { term, times } = terminal();
  await write(term, 'x'.repeat(90));
  await write(term, '\x1b[3J\r\nline 2');
  assertNumbersMatchText(term, times);
});

test('the scrollback wiped first, or in a write of its own, starts the count again too', async () => {
  const first = terminal();
  await write(first.term, lines(1, 9));
  await write(first.term, '\x1b[3J\x1b[H\x1b[2Jafter');
  assert.equal(first.times.lineAt(0)?.number, 1);
  const split = terminal();
  await write(split.term, lines(1, 9));
  await write(split.term, '\x1b[H\x1b[2J');
  await write(split.term, '\x1b[3Jafter');
  assert.equal(split.times.lineAt(0)?.number, 1);
});

/** Every row's number, down to the buffer's end. */
function allNumbers(term, times) {
  return Array.from({ length: term.buffer.normal.length }, (_, row) => times.lineAt(row)?.number ?? null);
}

test('lines written above a cursor that moved back up (as Claude Code redraws) are numbered, and stay so', async () => {
  const { term, times } = terminal();
  await write(term, `${lines(1, 3)}\x1b[2A`);
  assert.deepEqual(allNumbers(term, times), [1, 2, 3, null]);
  await write(term, '\r\x1b[2Bline 3 again\r\nline 4');
  assert.deepEqual(allNumbers(term, times), [1, 2, 3, 4]);
});

test('a resize with the cursor moved back up keeps the lines below it numbered', async () => {
  const { term, times } = terminal({ scrollback: 100 });
  await write(term, lines(1, 3));
  await write(term, '\x1b[2A');
  term.resize(WIDE_COLS, ROWS); // narrower, xterm itself pulls the rows below the cursor into the cursor's line
  assert.deepEqual(allNumbers(term, times).slice(0, 3), [1, 2, 3]);
});

test('erasing the scrollback (CSI 3J) leaves the screen\'s lines as they were', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 6));
  clock.ms = LATER_MS;
  await write(term, '\x1b[3J');
  assertNumbersMatchText(term, times);
  assert.equal(rows(term, times)[0].text, 'line 3');
  assert.equal(times.lineAt(0)?.at, START_MS);
});

test('a full-screen program clearing its own screen leaves the lines under it alone', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 2));
  clock.ms = LATER_MS;
  await write(term, '\x1b[?1049h\x1b[2Jfull\x1b[?1049l');
  await write(term, '\r\nline 3');
  assertNumbersMatchText(term, times);
  assert.equal(times.lineAt(0)?.at, START_MS);
});

test('rows the first output jumped over get no number', async () => {
  const { term, times } = terminal();
  await write(term, '\x1b[4;1Hx');
  assert.deepEqual(allNumbers(term, times), [null, null, null, 1]);
});

test('text the cursor then jumped below (with no line feed) is numbered', async () => {
  const { term, times } = terminal();
  await write(term, 'hello\x1b[4;1H');
  assert.deepEqual(allNumbers(term, times), [1, null, null, null]);
});

test('a resize while a full-screen program has the screen keeps the lines under it numbered', async () => {
  const { term, times } = terminal({ scrollback: 100 });
  await write(term, lines(1, 2));
  await write(term, '\x1b[?1049hfull');
  term.resize(WIDE_COLS, ROWS);
  await write(term, '\x1b[?1049l');
  await write(term, '\r\nline 3');
  assertNumbersMatchText(term, times);
  assert.deepEqual(allNumbers(term, times).slice(0, 3), [1, 2, 3]);
});

test('a smaller scrollback drops lines off the top with no output after it', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 6));
  term.options.scrollback = 0;
  times.sync();
  assertNumbersMatchText(term, times);
  assert.equal(rows(term, times)[0].text, 'line 3');
});

test('a reset terminal (its shell started again) starts a new screen and counts on', async () => {
  const { term, clock, times } = terminal();
  await write(term, lines(1, 2));
  term.reset();
  times.reset();
  clock.ms = LATER_MS;
  await write(term, 'new');
  assert.deepEqual(allNumbers(term, times), [3, null, null, null].slice(0, term.buffer.normal.length));
  assert.equal(times.lineAt(0)?.at, LATER_MS);
});

test('nothing is counted while a full-screen program has the screen', async () => {
  const { term, times } = terminal();
  await write(term, lines(1, 2));
  await write(term, `\x1b[?1049h${lines(100, 110)}\x1b[?1049l`);
  await write(term, '\r\nline 3');
  assertNumbersMatchText(term, times);
});
