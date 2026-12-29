// Settings › Appearance › Layout › Scrollbars (js/scrollbarlook.js): Minimal is a 1px line in the bar's own room, and a
// right-click on a scrollbar is told from one on what it scrolls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scrollbarsOf, onOwnBar, isOnScrollbar } from '../../src/Termilly.Desktop/wwwroot/js/scrollbarrules.js';

const css = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/scrollbars.css', import.meta.url), 'utf8');

/** A 100 x 100 list at 10, 10 with a 1px border, and an 8px bar where it scrolls. */
const list = ({ down = true, across = false } = {}) => ({
  clientLeft: 1, clientTop: 1, clientWidth: down ? 90 : 98, clientHeight: across ? 90 : 98,
  scrollWidth: across ? 300 : 90, scrollHeight: down ? 300 : 90,
  getBoundingClientRect: () => ({ left: 10, top: 10, right: 110, bottom: 110 }),
});
const style = { overflowX: 'auto', overflowY: 'auto', borderRightWidth: '1px', borderBottomWidth: '1px' };

test('scrollbars are standard until minimal is picked', () => {
  assert.equal(scrollbarsOf({}), undefined);
  assert.equal(scrollbarsOf({ scrollbars: 'standard' }), undefined);
  assert.equal(scrollbarsOf({ scrollbars: 'minimal' }), 'minimal');
});

test('a click on the bar at a list’s right is on its scrollbar, one on its rows or border isn’t', () => {
  assert.equal(onOwnBar(list(), style, 101, 50), true);
  assert.equal(onOwnBar(list(), style, 108.5, 50), true);
  assert.equal(onOwnBar(list(), style, 100, 50), false);
  assert.equal(onOwnBar(list(), style, 109, 50), false);
});

test('so is one on the bar at its bottom', () => {
  const wide = list({ down: false, across: true });
  assert.equal(onOwnBar(wide, style, 50, 105), true);
  assert.equal(onOwnBar(wide, style, 50, 100), false);
});

test('the border beside a bar and the corner between two are no scrollbar', () => {
  assert.equal(onOwnBar(list(), style, 105, 10.5), false);
  assert.equal(onOwnBar(list(), style, 105, 109.5), false);
  const both = { ...list({ across: true }), scrollHeight: 300 };
  assert.equal(onOwnBar(both, style, 105, 105), false);
  assert.equal(onOwnBar(both, style, 105, 50), true);
});

test('room kept for a scrollbar with nothing to scroll is none, nor is a part that doesn’t scroll', () => {
  assert.equal(onOwnBar({ ...list(), scrollHeight: 98 }, style, 105, 50), false);
  assert.equal(onOwnBar(list(), { ...style, overflowY: 'visible' }, 105, 50), false);
});

test('the drawn scrollbars count too: the sidebar’s and a terminal’s', () => {
  /** @type {string[]} */
  const asked = [];
  const target = /** @type {any} */ ({ closest: (/** @type {string} */ selector) => { asked.push(selector); return {}; } });
  assert.equal(isOnScrollbar(target, { clientX: 0, clientY: 0 }), true);
  assert.equal(asked[0], '.overlay-thumb, .xterm .scrollbar');
});

test('minimal draws a 1px accent line on every scrollbar and leaves the bar’s width alone', () => {
  const minimal = css.slice(css.indexOf(':root[data-scrollbars="minimal"]'));
  assert.match(minimal, /--scroll-line: inset calc\(-1 \* var\(--hairline\)\) 0 var\(--accent\)/);
  for (const bar of ['::-webkit-scrollbar-thumb {', '::-webkit-scrollbar-thumb:horizontal {', '.overlay-thumb', '.xterm .scrollbar.vertical > .slider']) assert.ok(minimal.includes(bar), bar);
  assert.doesNotMatch(minimal, /width:|--scroll-width/);
  // Chromium drops both on a scrollbar's thumb: the wide grey one stayed.
  assert.doesNotMatch(minimal, /scrollbar-thumb:(is\(|vertical)/);
});
