// Tests for showing a pick list's highlighted row (src/Termilly.Desktop/wwwroot/js/dom.js scrollIntoList): only the list
// scrolls. scrollIntoView also scrolled the pane and the window around a list taller than the room above the Chat
// box, pushing the title bar out of sight. Run with: node --test tests/js/scrollinlist.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import './domstub.mjs';

const { scrollIntoList } = await import('../../src/Termilly.Desktop/wwwroot/js/dom.js');

/** A list from top to bottom on screen, scrolled by scrollTop. */
const list = (top, bottom, scrollTop = 0) => ({ scrollTop, getBoundingClientRect: () => ({ top, bottom }) });
/** A row from top to bottom on screen; it would scroll the page if asked. */
const row = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }), scrollIntoView: () => assert.fail('scrolled the page') });

test('a row above the list scrolls the list up to it', () => {
  const l = list(100, 300, 50);
  scrollIntoList(l, row(80, 100));
  assert.equal(l.scrollTop, 30);
});

test('a row below the list scrolls the list down to it', () => {
  const l = list(100, 300, 0);
  scrollIntoList(l, row(290, 320));
  assert.equal(l.scrollTop, 20);
});

test('a row in sight leaves the list as it is', () => {
  const l = list(100, 300, 10);
  scrollIntoList(l, row(150, 170));
  assert.equal(l.scrollTop, 10);
});
