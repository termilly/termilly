// Tests for a chat feed that goes on showing its newest line as its pane changes size
// (src/Termilly.Desktop/wwwroot/js/feedfollow.js).
// Run with: node --test tests/js/feedfollow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { followOnResize } = await import('../../src/Termilly.Desktop/wwwroot/js/feedfollow.js');

const SLACK = 40;
const isFollowing = feed => feed.scrollHeight - feed.scrollTop - feed.clientHeight < SLACK;

const atEnd = feed => feed.scrollTop === feed.scrollHeight - feed.clientHeight;

/** A feed 1000px of lines tall in a 300px pane, at its end, and the observer watching it. */
function watched() {
  const listeners = {};
  let top = 700;
  // As a browser has it: never past its end, and where it was when the pane is made lower.
  const feed = {
    scrollHeight: 1000, clientHeight: 300, clientWidth: 500,
    get scrollTop() { return top; },
    set scrollTop(to) { top = Math.max(0, Math.min(to, this.scrollHeight - this.clientHeight)); },
    addEventListener: (name, f) => { listeners[name] = f; },
  };
  // The first observer is the feed's, the second its whole box's, the third its lines'.
  const observers = [];
  const resized = () => observers[0].f();
  const refits = [];
  class Observer { constructor(f) { this.f = f; this.on = []; observers.push(this); } observe(el) { this.on.push(el); } unobserve(el) { this.on.splice(this.on.indexOf(el), 1); } }
  const follower = followOnResize(feed, { isFollowing, onResized: () => refits.push(feed.clientHeight), Observer });
  return { feed, refits, follower, watchedLines: () => observers[2].on,
    linesResized: height => { feed.scrollHeight = height; observers[2].f(); },
    resizeBox: height => { feed.clientHeight = height; observers[1].f(); }, resize: height => { feed.clientHeight = height; resized(); }, scrolled: () => listeners.scroll(),
    hide: () => { Object.assign(feed, { scrollHeight: 0, clientHeight: 0, clientWidth: 0 }); resized(); },
    show: () => { Object.assign(feed, { scrollHeight: 1000, clientHeight: 300, clientWidth: 500 }); resized(); }, scrollTo: top => { feed.scrollTop = top; listeners.scroll(); } };
}

test('a feed at its end stays at its end when its pane shrinks by more than the slack', () => {
  const w = watched();
  w.resize(150);
  assert.ok(atEnd(w.feed));
  assert.deepEqual(w.refits, [150]);
});

test('it still follows after shrinking step by step', () => {
  const w = watched();
  for (const height of [250, 200, 150, 100]) w.resize(height);
  assert.ok(atEnd(w.feed));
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
  assert.ok(atEnd(w.feed));
});

// Its own scroll to the end is heard a frame later, when a fast drag has made the pane lower again already.
test('a scroll heard at a size not yet seen says nothing about following', () => {
  const w = watched();
  w.resize(250);
  w.feed.clientHeight = 150;
  w.scrolled();
  w.resize(150);
  assert.ok(atEnd(w.feed));
});

test('a feed scrolled up is where it was when its view shows again', () => {
  const w = watched();
  w.scrollTo(200);
  w.hide();
  w.show();
  assert.equal(w.feed.scrollTop, 200);
});

test('a feed at its end is at its end when its view shows again', () => {
  const w = watched();
  w.hide();
  w.feed.scrollTop = 0;
  w.show();
  assert.ok(atEnd(w.feed));
});

// A line out of sight has a guessed height until it's first seen.
test('a feed at its end stays there as its lines take their real height', () => {
  const w = watched();
  w.linesResized(1200);
  assert.ok(atEnd(w.feed));
});

test('lines taking their real height don\'t undo a scroll up that just began', () => {
  const w = watched();
  w.scrollTo(690); // within the slack
  w.linesResized(1200);
  assert.equal(w.feed.scrollTop, 690);
});

test('the same lines are watched once, and no longer once others take their place', () => {
  const w = watched();
  w.follower.watchLines('a');
  w.follower.watchLines('a');
  assert.deepEqual(w.watchedLines(), ['a']);
  w.follower.watchLines('b');
  assert.deepEqual(w.watchedLines(), ['b']);
  w.follower.watchLines(null);
  assert.deepEqual(w.watchedLines(), []);
});

// A jump to a prompt lays every line out first, and scrolls smoothly: its first step comes a frame later.
test('lines laid out for a jump up from the end don\'t take it back', () => {
  const w = watched();
  w.follower.letGo();
  w.linesResized(1200);
  assert.equal(w.feed.scrollTop, 700);
  w.scrollTo(900);
  w.linesResized(1300);
  assert.ok(atEnd(w.feed));
});

// In Focus the feed goes under the prompt box: longer, with as much more padding, so the room for its lines is the same.
test('a feed made longer by its padding alone goes on hearing its scrolls', () => {
  const w = watched();
  w.feed.scrollHeight = 1100;
  w.resizeBox(400);
  w.scrollTo(200);
  w.resize(300);
  assert.equal(w.feed.scrollTop, 200);
});

test('a change of size both observers tell of is looked at once', () => {
  const w = watched();
  w.resize(150);
  w.resizeBox(150);
  assert.deepEqual(w.refits, [150]);
});
