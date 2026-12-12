// Tests for a chat feed that goes on showing its newest line as its pane changes size
// (src/Termilly.Desktop/wwwroot/js/feedfollow.js).
// Run with: node --test tests/js/feedfollow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { followOnResize } = await import('../../src/Termilly.Desktop/wwwroot/js/feedfollow.js');

const SLACK = 40;
const isFollowing = feed => feed.scrollHeight - feed.scrollTop - feed.clientHeight < SLACK;

/** A feed 1000px of lines tall in a 300px pane, at its end, and the observer watching it. */
function watched() {
  const listeners = {};
  const feed = { scrollHeight: 1000, clientHeight: 300, scrollTop: 700, addEventListener: (name, f) => { listeners[name] = f; } };
  let resized = () => {};
  const refits = [];
  class Observer { constructor(f) { resized = f; } observe() {} }
  followOnResize(feed, { isFollowing, onResized: () => refits.push(feed.clientHeight), Observer });
  return { feed, refits, resize: height => { feed.clientHeight = height; resized(); }, scrollTo: top => { feed.scrollTop = top; listeners.scroll(); } };
}

test('a feed at its end stays at its end when its pane shrinks by more than the slack', () => {
  const w = watched();
  w.resize(150);
  assert.equal(w.feed.scrollTop, 1000);
  assert.deepEqual(w.refits, [150]);
});

test('it still follows after shrinking step by step', () => {
  const w = watched();
  for (const height of [250, 200, 150, 100]) w.resize(height);
  assert.equal(w.feed.scrollTop, 1000);
});

test('a feed the user scrolled up stays where it is', () => {
  const w = watched();
  w.scrollTo(200);
  w.resize(150);
  assert.equal(w.feed.scrollTop, 200);
});

test('scrolled back to its end, it follows again', () => {
  const w = watched();
  w.scrollTo(200);
  w.scrollTo(700);
  w.resize(150);
  assert.equal(w.feed.scrollTop, 1000);
});
