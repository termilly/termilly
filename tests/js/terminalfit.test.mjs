// Tests for fitting terminals to their panes while the window, the sidebar or a split changes size (js/terminalfit.js):
// the terminals in sight follow at once, a long history is wrapped again only once the size settles, and the
// terminals of the workspaces out of sight are fitted after that, one a frame.
// Run with: node --test tests/js/terminalfit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { fitScheduler, fitTerminal, LIVE_REWRAP_LINES } = await import('../../src/Termilly.Desktop/wwwroot/js/terminalfit.js');

/** A terminal of cols x rows holding a history of the given length, proposed to become `to`. */
const termOf = (cols, rows, lines, to) => {
  const term = { cols, rows, calls: [], buffer: { active: { length: lines, viewportY: lines, baseY: lines, cursorY: 0 } },
    resize(c, r) { this.calls.push(`resize ${c}x${r}`); this.cols = c; this.rows = r; },
    scrollToBottom() { this.calls.push('bottom'); }, registerMarker: () => null };
  const fit = { proposeDimensions: () => to, fit() { term.resize(to.cols, to.rows); } };
  return { id: `t${cols}${rows}${lines}`, view: { term, fit } };
};

test('a short history is wrapped again at once, live or not', () => {
  const tab = termOf(80, 24, LIVE_REWRAP_LINES, { cols: 70, rows: 20 });
  fitTerminal(tab, true);
  assert.deepEqual(tab.view.term.calls, ['resize 70x20', 'bottom']);
});

test('live, a long history keeps its width and only takes the new height', () => {
  const tab = termOf(80, 24, LIVE_REWRAP_LINES + 1, { cols: 70, rows: 20 });
  fitTerminal(tab, true);
  assert.deepEqual(tab.view.term.calls, ['resize 80x20', 'bottom']);
});

test('live, a long history whose height stays is left alone', () => {
  const tab = termOf(80, 24, 5000, { cols: 70, rows: 24 });
  fitTerminal(tab, true);
  assert.deepEqual(tab.view.term.calls, []);
});

test('settled, a long history takes the new width too', () => {
  const tab = termOf(80, 24, 5000, { cols: 70, rows: 20 });
  fitTerminal(tab, false);
  assert.deepEqual(tab.view.term.calls, ['resize 70x20', 'bottom']);
});

test('a terminal with no size to take (not laid out) is left alone', () => {
  const tab = termOf(80, 24, 10, undefined);
  fitTerminal(tab, false);
  assert.deepEqual(tab.view.term.calls, []);
});

/** A scheduler over fake frames and timers, recording which terminal was fitted how. */
const harness = tabs => {
  const frames = [];
  let timer = null;
  let clock = 0;
  const fitted = [];
  const schedule = fitScheduler({
    tabs: () => tabs,
    inSight: tab => tab.shown,
    waits: tab => !!tab.covered,
    held: tab => !!tab.moving,
    fit: (tab, live) => fitted.push(`${tab.id}${live ? ' live' : ''}`),
    frame: f => frames.push(f) && frames.length,
    cancelFrame: n => { frames[n - 1] = null; },
    later: f => { timer = f; return 1; },
    cancelLater: () => { timer = null; },
    now: () => clock,
  });
  const runFrames = () => { while (frames.some(Boolean)) { const i = frames.findIndex(Boolean); const f = frames[i]; frames[i] = null; f(); } };
  return { tick: ms => { clock += ms; }, schedule, fitted, runFrames, settle: () => { const f = timer; timer = null; f?.(); }, nextFrame: () => { const i = frames.findIndex(Boolean); const f = frames[i]; frames[i] = null; f?.(); } };
};

test('a single change fits the terminals in sight fully at once, however many times it asks', () => {
  const h = harness([{ id: 'a', shown: true }, { id: 'b', shown: false }]);
  h.schedule();
  h.tick(1);
  h.schedule();
  h.runFrames();
  assert.deepEqual(h.fitted, ['a']);
});

test('while the size goes on changing only the terminals in sight are fitted, live, once a frame', () => {
  const h = harness([{ id: 'a', shown: true }, { id: 'b', shown: false }]);
  h.schedule();
  h.runFrames();
  h.fitted.length = 0;
  h.tick(16);
  h.schedule();
  h.schedule();
  h.runFrames();
  assert.deepEqual(h.fitted, ['a live']);
});

test('a change well after the last is a single change again', () => {
  const h = harness([{ id: 'a', shown: true }]);
  h.schedule();
  h.tick(1000);
  h.schedule();
  h.runFrames();
  assert.deepEqual(h.fitted, ['a']);
});

test('a terminal closed, or taken by a phone, before its turn out of sight is left alone', () => {
  const tabs = [{ id: 'a', shown: true }, { id: 'b', shown: false }, { id: 'c', shown: false }];
  const h = harness(tabs);
  h.schedule();
  h.runFrames();
  h.settle();
  tabs.splice(1, 1);
  h.fitted.length = 0;
  h.nextFrame();
  h.nextFrame();
  assert.deepEqual(h.fitted, ['c']);
});

test('once the size settles, those in sight are fitted fully, then the others one a frame', () => {
  const h = harness([{ id: 'a', shown: true }, { id: 'b', shown: false }, { id: 'c', shown: false }]);
  h.schedule();
  h.runFrames();
  h.fitted.length = 0;
  h.settle();
  assert.deepEqual(h.fitted, ['a']);
  h.nextFrame();
  assert.deepEqual(h.fitted, ['a', 'b']);
  h.nextFrame();
  assert.deepEqual(h.fitted, ['a', 'b', 'c']);
});

test('a new change of size stops the fitting of those out of sight and starts again', () => {
  const h = harness([{ id: 'a', shown: true }, { id: 'b', shown: false }, { id: 'c', shown: false }]);
  h.schedule();
  h.runFrames();
  h.settle();
  h.nextFrame(); // b
  h.fitted.length = 0;
  h.tick(16);
  h.schedule();
  h.runFrames();
  assert.deepEqual(h.fitted, ['a live']);
});

test('while the size goes on changing, a terminal covered by its Chat view waits; settled, it is fitted', () => {
  const h = harness([{ id: 'a', shown: true }, { id: 'b', shown: true, covered: true }]);
  h.schedule();
  h.runFrames();
  h.fitted.length = 0;
  h.tick(16);
  h.schedule();
  h.runFrames();
  assert.deepEqual(h.fitted, ['a live']);
  h.fitted.length = 0;
  h.settle();
  assert.deepEqual(h.fitted, ['a', 'b']);
});

// At once, its size told to the agent would be the first of a drag's: the agent would draw itself twice.
test('a single change fits a covered terminal once the size settles, not before', () => {
  const h = harness([{ id: 'b', shown: true, covered: true }]);
  h.schedule();
  h.runFrames();
  assert.deepEqual(h.fitted, []);
  h.settle();
  assert.deepEqual(h.fitted, ['b']);
});

test('a divider only measures its panes and a concurrent full resize takes precedence', () => {
  const tabs = ['a', 'b', 'c'].map(id => ({ id, shown: true }));
  const h = harness(tabs);
  h.schedule(new Set(['a']));
  h.schedule(new Set(['b']));
  h.runFrames();
  assert.deepEqual(h.fitted, ['a', 'b']);
  h.fitted.length = 0;
  h.schedule(new Set(['a']));
  h.schedule();
  h.schedule(new Set(['b']));
  h.runFrames();
  assert.deepEqual(h.fitted, ['a live', 'b live', 'c live']);
});

test('reads each pane once before any terminal writes, and clears only a changed size', () => {
  const events = [];
  const tabs = [75, 80, 90].map(cols => {
    const tab = termOf(cols, 24, 10, { cols: 80, rows: 24 });
    tab.view.fit.proposeDimensions = () => { events.push('read'); return { cols: 80, rows: 24 }; };
    tab.view.term._core = { _renderService: { clear: () => events.push('clear') } };
    return tab;
  });
  let draw;
  const schedule = fitScheduler({
    tabs: () => tabs, inSight: () => true, waits: () => false, fit: fitTerminal,
    frame: f => { draw = f; return 1; }, cancelFrame() {}, later: () => 1, cancelLater() {}, now: () => 0,
  });
  schedule();
  draw();
  assert.deepEqual(events, ['read', 'read', 'read', 'clear', 'clear']);
});

test('a terminal moving into its new place (js/layoutmotion.js) is fitted neither at once nor as the size settles', () => {
  const tabs = [{ id: 'a', shown: true }, { id: 'b', shown: true, moving: true }, { id: 'c', shown: false, moving: true }];
  const h = harness(tabs);
  h.schedule();
  h.runFrames();
  h.settle();
  h.runFrames();
  assert.deepEqual(h.fitted, ['a', 'a']);
});

test('once there, it is fitted fully in one go when the move asks again', () => {
  const tabs = [{ id: 'a', shown: true, moving: true }];
  const h = harness(tabs);
  h.schedule();
  h.runFrames();
  h.tick(200);
  tabs[0].moving = false;
  h.schedule();
  h.runFrames();
  assert.deepEqual(h.fitted, ['a']);
});
