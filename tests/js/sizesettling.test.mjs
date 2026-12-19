// Tests for a terminal's size settling (src/Termilly.Desktop/wwwroot/js/sizesettling.js): from a change of size until
// its agent has had time to draw itself again, the screen is half old and half new, and nothing should be read into it.
// Run with: node --test tests/js/sizesettling.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { sizeSettling, SETTLING_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/sizesettling.js');

/** A clock a test moves. */
const clock = () => { let now = 1000; return { now: () => now, tick: ms => { now += ms; } }; };

test('a terminal never resized is settled', () => {
  const s = sizeSettling(clock().now);
  assert.equal(s.msLeft({}), 0);
});

test('just resized, it is settling for the whole wait', () => {
  const c = clock(), s = sizeSettling(c.now), tab = {};
  s.resized(tab);
  assert.equal(s.msLeft(tab), SETTLING_MS);
  c.tick(100);
  assert.equal(s.msLeft(tab), SETTLING_MS - 100);
});

test('each further resize starts the wait again', () => {
  const c = clock(), s = sizeSettling(c.now), tab = {};
  s.resized(tab);
  c.tick(SETTLING_MS - 1);
  s.resized(tab);
  c.tick(SETTLING_MS - 1);
  assert.equal(s.msLeft(tab), 1);
});

test('once the wait is over it is settled, and other terminals never waited', () => {
  const c = clock(), s = sizeSettling(c.now), tab = {}, other = {};
  s.resized(tab);
  assert.equal(s.msLeft(other), 0);
  c.tick(SETTLING_MS);
  assert.equal(s.msLeft(tab), 0);
});
