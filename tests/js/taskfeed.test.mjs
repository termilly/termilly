// Tests for a task output's window (src/Termilly.Desktop/wwwroot/js/taskfeed.js): its end first, what's added, and
// earlier text as it's asked for, never more than MAX_TEXT at once, so all of a long log can be read.
// Run with: node --test tests/js/taskfeed.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (as tests/js/tasklist.test.mjs).
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { newWindow, received, receivedEarlier, askEarlier, textOf, hasEarlier, MAX_TEXT, OUTPUT_CHANGE } = await import(`${js}taskfeed.js`);
const { TASK_OUTPUT_LIMIT } = await import(`${js}constants.js`);

const PIECE = TASK_OUTPUT_LIMIT.pieceBytes;
const EARLIER = TASK_OUTPUT_LIMIT.earlierBytes;

/** A log longer than the window, one ASCII line after another: its bytes are its characters. */
const longLog = () => `first line\n${Array.from({ length: 170_000 }, (_, i) => `${i} ${'x'.repeat(100)}\n`).join('')}last line\n`;

/** What the host sends of a file's end: up to MAX_TEXT, in pieces, the first a reset. */
function end(win, log) {
  for (let at = Math.max(0, log.length - MAX_TEXT); at < log.length; at += PIECE) {
    received(win, { text: log.slice(at, at + PIECE), reset: at === Math.max(0, log.length - MAX_TEXT), at });
  }
}

/** The user asks for earlier text, and the host answers. */
function earlier(win, log) {
  assert.ok(askEarlier(win));
  const before = win.chunks[0].at;
  const at = Math.max(0, before - EARLIER);
  return receivedEarlier(win, { text: log.slice(at, before), at, before });
}

test('a log past the limit opens at its end, and live output is added', () => {
  const log = longLog();
  assert.ok(log.length > MAX_TEXT);
  const win = newWindow();
  end(win, log);
  assert.ok(textOf(win).endsWith('last line\n'));
  assert.ok(hasEarlier(win));
  // Full already: its oldest piece goes, so it's drawn again.
  assert.equal(received(win, { text: 'live line\n', reset: false, at: log.length }), OUTPUT_CHANGE.whole);
  assert.ok(textOf(win).endsWith('last line\nlive line\n'));
  assert.ok(textOf(win).length <= MAX_TEXT);
});

test('reading back reaches the first line, holding no more than the limit', () => {
  const log = longLog();
  const win = newWindow();
  end(win, log);
  while (hasEarlier(win)) {
    assert.ok(earlier(win, log));
    assert.ok(textOf(win).length <= MAX_TEXT);
  }
  assert.ok(textOf(win).startsWith('first line\n'));
  assert.equal(textOf(win), log.slice(0, textOf(win).length));
  // Its end went, so what's added waits for Back to latest.
  assert.equal(win.live, false);
  assert.equal(received(win, { text: 'live line\n', reset: false, at: log.length }), null);
});

test('back to latest shows the end again, with the live output', () => {
  const log = `${longLog()}live line\n`;
  const win = newWindow();
  end(win, log);
  earlier(win, log);
  assert.equal(win.live, false);
  win.toLatest = true;
  end(win, log);
  assert.equal(win.live, true);
  assert.equal(win.reading, false);
  assert.ok(textOf(win).endsWith('last line\nlive line\n'));
});

test('new output past the limit drops the start, which can still be read back', () => {
  const win = newWindow();
  received(win, { text: 'start\n', reset: true, at: 0 });
  let at = 6;
  while (textOf(win).startsWith('start')) {
    assert.ok([OUTPUT_CHANGE.added, OUTPUT_CHANGE.whole].includes(received(win, { text: 'y'.repeat(PIECE), reset: false, at })));
    at += PIECE;
  }
  assert.ok(textOf(win).length <= MAX_TEXT);
  assert.ok(hasEarlier(win));
});

test('earlier text for a window that has moved since is left out', () => {
  const win = newWindow();
  received(win, { text: 'end\n', reset: true, at: 100 });
  assert.equal(receivedEarlier(win, { text: 'stale', at: 0, before: 50 }), null);
  assert.equal(textOf(win), 'end\n');
});

test('output added while an earlier page is on its way leaves the start where it was, so the page is taken', () => {
  const log = longLog();
  const win = newWindow();
  end(win, log);
  assert.ok(askEarlier(win));
  const before = win.chunks[0].at;
  // The window is full: the first piece added stops it following, rather than dropping its start.
  assert.equal(received(win, { text: 'live line\n', reset: false, at: log.length }), OUTPUT_CHANGE.stopped);
  assert.equal(received(win, { text: 'more\n', reset: false, at: log.length + 10 }), null);
  assert.equal(win.chunks[0].at, before);
  const at = before - EARLIER;
  assert.ok(receivedEarlier(win, { text: log.slice(at, before), at, before }));
  assert.equal(win.chunks[0].at, at);
});

test('while reading back with room left, output is still added and the start stays put', () => {
  const win = newWindow();
  received(win, { text: 'middle\n', reset: true, at: 50 });
  assert.ok(askEarlier(win));
  assert.equal(received(win, { text: 'live\n', reset: false, at: 57 }), OUTPUT_CHANGE.added);
  assert.ok(receivedEarlier(win, { text: 'start\n', at: 0, before: 50 }));
  assert.equal(textOf(win), 'start\nmiddle\nlive\n');
});

test('an end the host sends unasked while reading back leaves what is read; Back to latest brings it', () => {
  const win = newWindow();
  received(win, { text: 'middle\n', reset: true, at: 50 });
  askEarlier(win);
  receivedEarlier(win, { text: 'start\n', at: 0, before: 50 });
  assert.equal(received(win, { text: 'grew a lot\n', reset: true, at: 900 }), OUTPUT_CHANGE.stopped);
  assert.equal(textOf(win), 'start\nmiddle\n');
  assert.equal(win.live, false);
  win.toLatest = true;
  assert.equal(received(win, { text: 'the end\n', reset: true, at: 950 }), OUTPUT_CHANGE.latest);
  assert.equal(textOf(win), 'the end\n');
  assert.equal(received(win, { text: 'live\n', reset: false, at: 958 }), OUTPUT_CHANGE.added);
});
