// Tests for menutab.js: a title bar button's menu hangs from the bar's edge as a tab of the button (design B,
// research/mockups/menu-blend), on whichever edge the bar is docked, and stays a floating card where it can't.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tabPlacement } from '../../src/Termilly.Desktop/wwwroot/js/menutab.js';
import { SIDE } from '../../src/Termilly.Desktop/wwwroot/js/dom.js';

/**
 * A rectangle as getBoundingClientRect gives it.
 * @param {number} left @param {number} top @param {number} width @param {number} height
 */
const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });

const view = { width: 1600, height: 900 };
const menu = { width: 300, height: 400 };
/** The title bar along the top, 42px tall, and a 30 x 28 button in it. */
const titlebar = rect(0, 0, 1600, 42);

test('below the top bar the menu hangs from its bottom edge, lined up with the button, and the tab reaches it', () => {
  const placed = tabPlacement(rect(200, 7, 30, 28), titlebar, menu, view, SIDE.below);
  assert.deepEqual(placed, { left: 200, top: 41, reach: 7, align: 'start' });
});

test('near the window\'s right edge the menu lines up with the button\'s right side instead', () => {
  const placed = tabPlacement(rect(1500, 7, 30, 28), titlebar, menu, view, SIDE.below);
  assert.deepEqual(placed, { left: 1230, top: 41, reach: 7, align: 'end' });
});

test('docked on the left, the menu opens beside the bar, from its right edge', () => {
  const placed = tabPlacement(rect(10, 100, 30, 28), rect(6, 0, 38, 900), menu, view, SIDE.right);
  assert.deepEqual(placed, { left: 43, top: 100, reach: 4, align: 'start' });
});

test('docked at the bottom, the menu opens above the bar', () => {
  const placed = tabPlacement(rect(200, 862, 30, 28), rect(0, 858, 1600, 36), menu, view, SIDE.above);
  assert.deepEqual(placed, { left: 200, top: 459, reach: 4, align: 'start' });
});

test('a menu with no room against the bar stays a floating card', () => {
  assert.equal(tabPlacement(rect(200, 7, 30, 28), titlebar, { width: 300, height: 880 }, view, SIDE.below), null);
});

test('a menu that would cross the window\'s margin along the bar stays a floating card', () => {
  // Level with a button 2px from the top it would start inside the 8px margin; level with its end, above the window.
  assert.equal(tabPlacement(rect(1566, 2, 30, 28), rect(1562, 0, 38, 900), menu, view, SIDE.left), null);
});

test('the tab reaches exactly to the menu, which sits on whole pixels, even from a button between pixels', () => {
  const placed = tabPlacement(rect(200.5, 7.25, 30, 28), rect(0, 0, 1600, 42.5), menu, view, SIDE.below);
  assert.equal(placed?.top, 42);
  assert.equal(placed.top + 1 - placed.reach, 35.25, 'the tab doesn\'t end at the menu\'s edge');
});
