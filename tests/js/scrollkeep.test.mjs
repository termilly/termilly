// Tests for keeping what a terminal or a scrolling part of its pane shows when the layout is drawn again or the pane
// changes size (js/scrollkeep.js): the same line stays at the top, or the end stays the end.
// Run with: node --test tests/js/scrollkeep.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { keepTermScroll, keepElementScroll } = await import('../../src/Termilly.Desktop/wwwroot/js/scrollkeep.js');

const termAt = (viewportY, baseY) => {
  const markers = [];
  const term = { cols: 80, rows: 10, buffer: { active: { viewportY, baseY, cursorY: 0, getLine: () => ({ isWrapped: false }) } }, calls: [],
    registerMarker(offset) { const m = { line: baseY + offset, isDisposed: false, dispose() { this.isDisposed = true; } }; markers.push(m); return m; },
    scrollToBottom() { this.calls.push('bottom'); }, scrollToLine(n) { this.calls.push(n); }, markers };
  return term;
};

test('a terminal at its end stays at its end', () => {
  const term = termAt(500, 500);
  const restore = keepTermScroll(term);
  restore();
  assert.deepEqual(term.calls, ['bottom']);
});

test('a terminal scrolled up shows the same top line again, wherever re-wrapping moved it', () => {
  const term = termAt(300, 500);
  const restore = keepTermScroll(term);
  term.markers[0].line = 340; // a narrower pane wrapped the lines above it into more rows
  restore();
  assert.deepEqual(term.calls, [340]);
  assert.ok(term.markers[0].isDisposed);
});

test('the new scroll range is available before restoring a row beyond the old bottom', () => {
  const term = termAt(420, 568);
  const b = term.buffer.active;
  let limit = b.baseY;
  term._core = { _viewport: { _sync() { limit = b.baseY; } } };
  term.scrollToLine = line => { b.viewportY = Math.min(line, limit); };
  const restore = keepTermScroll(term);
  b.baseY = 1168;
  term.markers[0].line = 840;
  restore();
  assert.equal(b.viewportY, 840);
});

test('a wrapped top row stays within its logical line when it splits or disappears', () => {
  for (const [cols, expected] of [[40, 202], [160, 200]]) {
    const term = termAt(101, 500);
    const b = term.buffer.active;
    b.getLine = i => ({ isWrapped: i === 101 });
    const restore = keepTermScroll(term);
    assert.equal(term.markers[0].line, 100);
    term.cols = cols;
    term.markers[0].line = 200;
    b.getLine = i => ({ isWrapped: cols === 40 && (i === 201 || i === 202) });
    restore();
    assert.deepEqual(term.calls, [expected]);
  }
});

/** A scroller with rows of children, whose tops move as the scroller is laid out again. */
const scroller = ({ scrollTop, scrollHeight = 1000, clientHeight = 200, rows }) => {
  const el = { scrollTop, scrollLeft: 0, scrollHeight, clientHeight, isConnected: true, rows,
    getBoundingClientRect: () => ({ top: 0 }),
    children: rows.map((_, i) => ({ getBoundingClientRect: () => ({ top: el.rows[i] - el.scrollTop, bottom: el.rows[i] + 50 - el.scrollTop }) })) };
  return el;
};

test('a scrolled part at its end stays at its end, however tall it has grown', () => {
  const el = scroller({ scrollTop: 800, rows: [0, 400, 800] });
  const restore = keepElementScroll(el);
  el.scrollHeight = 1600;
  el.scrollTop = 0;
  restore();
  assert.equal(el.scrollTop, 1600 - 200);
});

test('a scrolled part keeps the row at its top where it was, after a narrower width moved it down', () => {
  const el = scroller({ scrollTop: 410, rows: [0, 400, 800] });
  const restore = keepElementScroll(el);
  // Laid out again narrower: the row that was at 400 is now at 700, and the scroll was lost.
  el.rows = [0, 700, 1300];
  el.scrollHeight = 1600;
  el.scrollTop = 0;
  restore();
  assert.equal(el.scrollTop, 710);
});

test('a part not scrolled is left alone', () => {
  const el = scroller({ scrollTop: 0, rows: [0, 400] });
  assert.equal(keepElementScroll(el), null);
});
