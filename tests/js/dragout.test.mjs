// Tests for when a dragged terminal or panel goes out into a window of its own (js/dragout.js): once a fifth of it is
// out of where it was.
// Run with: node --test tests/js/dragout.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { movedOut } = await import('../../src/Termilly.Desktop/wwwroot/js/dragout.js');
const box = { width: 400, height: 300 };

test('a drag that leaves less than a fifth of it out stays', () => {
  assert.equal(movedOut(box, 0, 0), false);
  assert.equal(movedOut(box, 79, 0), false);
  assert.equal(movedOut(box, 0, -59), false);
});

test('a fifth or more out, in any direction, goes out', () => {
  assert.equal(movedOut(box, 80, 0), true);
  assert.equal(movedOut(box, -80, 0), true);
  assert.equal(movedOut(box, 0, 60), true);
  assert.equal(movedOut(box, 0, -60), true);
  assert.equal(movedOut(box, 45, 35), true, 'diagonally, what is out of both sides counts');
  assert.equal(movedOut(box, 1000, 1000), true);
});

test('nothing to measure goes nowhere', () => {
  assert.equal(movedOut({ width: 0, height: 0 }, 50, 50), false);
});

const { takeFocus } = await import('../../src/Termilly.Desktop/wwwroot/js/dragout.js');
const panelWith = inside => {
  const panel = { tabIndex: -1, hasAttribute: () => false, setAttribute: (k, v) => { panel[k] = v; }, focused: false,
    focus() { this.focused = true; }, contains: el => el === inside, ownerDocument: { activeElement: null } };
  return panel;
};

test('a press on a panel\'s title bar makes it the one in use, as a click inside it does', () => {
  const panel = panelWith({});
  takeFocus(panel);
  assert.equal(panel.focused, true);
  assert.equal(panel.tabindex, '-1', 'it can hold the focus without joining the Tab order');
});

test('a panel that has the keyboard already keeps it where it is', () => {
  const field = {};
  const panel = panelWith(field);
  panel.ownerDocument.activeElement = field;
  takeFocus(panel);
  assert.equal(panel.focused, false);
});

const { onTitlePress } = await import('../../src/Termilly.Desktop/wwwroot/js/dragout.js');

test('a press on a window\'s title bar shown over the page (macOS) lights it; on its buttons, the button keeps it', () => {
  const listeners = {};
  const header = { addEventListener: (type, fn) => { listeners[type] = fn; } };
  const box = panelWith({});
  onTitlePress(header, box);
  listeners.pointerdown({ button: 0, target: { closest: () => ({}) } });
  assert.equal(box.focused, false, 'a press on a button');
  listeners.pointerdown({ button: 0, target: { closest: () => null } });
  assert.equal(box.focused, true);
});

test('going out, the outline is the window it opens in: its size, where it opens, with no small preview', () => {
  const panes = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/js/panes.js', import.meta.url), 'utf8');
  assert.match(panes, /movedOut\(from, x - e\.clientX, y - e\.clientY\)\) drop = \{ target: tab, zone: ZONE\.window, rect: openingAt\(from, x, y\), inPlace: true \};/);
  assert.match(panes, /drop\.target === dragged && !drop\.inPlace \? shot : null/);
  assert.match(panes, /else showOutline\(out && last && !followsPicture \? openingAt\(from, last\.x, last\.y\) : null, ZONE\.window\);/);
  // On Windows the dragged picture is the window's preview: an outline over it only blurs its edges.
  assert.match(panes, /showOutline\(drop\?\.inPlace && followsPicture \? null : drop\?\.rect \?\? null,/);
  assert.match(panes, /const at = followsPicture \? \{ x: x - grip\.x, y: y - grip\.y \} : \{ x: x - OFFSET_PX, y: y - OFFSET_PX \};/);
});

test('the window\'s outline keeps up with the pointer: it doesn\'t slide after it as a split\'s outline does', () => {
  const panes = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/js/panes.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/tags.css', import.meta.url), 'utf8');
  assert.match(panes, /dropPreview\.classList\.toggle\(FOLLOWS, zone === ZONE\.window\);/);
  assert.match(css, /#drop-preview\.follows \{ transition: opacity 0\.12s; \}/);
});
