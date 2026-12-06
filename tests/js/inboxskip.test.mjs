// Tests for Skip terminals in view (src/Termilly.Desktop/wwwroot/js/inboxskip.js): what a terminal on screen says stays
// out of the notification center. Run with: node --test tests/js/inboxskip.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { shownInLayout, inViewSkips } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxskip.js');
const { STATUS } = await import('../../src/Termilly.Desktop/wwwroot/js/inboxhistory.js');

/** A tab group showing one of its tabs. */
const group = active => ({ kind: 'tabs', items: [{ kind: 'leaf', tabId: 't1' }, { kind: 'leaf', tabId: 't2' }], active });

test('a terminal with a place of its own, or the tab its group shows, is on screen; a hidden tab in the group is not', () => {
  assert.equal(shownInLayout(null, 't1'), true);
  assert.equal(shownInLayout(group('t1'), 't1'), true);
  assert.equal(shownInLayout(group('t1'), 't2'), false);
});

test('a finish or an error from a hidden tab in the active workspace comes in', () => {
  const skips = inViewSkips();
  assert.equal(skips.skips({ tabId: 't2', key: 'done@1', status: STATUS.done, onScreen: false }), false);
  assert.equal(skips.skips({ tabId: 't2', key: 'error@2', status: STATUS.error, onScreen: false }), false);
});

test('a finish or an error seen as it happened never comes in, even once the terminal is off screen', () => {
  const skips = inViewSkips();
  assert.equal(skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, onScreen: true }), true);
  assert.equal(skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, onScreen: false }), true);
  // Its next news is decided afresh.
  assert.equal(skips.skips({ tabId: 't1', key: 'error@2', status: STATUS.error, onScreen: false }), false);
});

test('an unanswered request stays out while on screen and comes in once the user switches tabs or leaves the window', () => {
  const skips = inViewSkips();
  assert.equal(skips.skips({ tabId: 't1', key: 'needs@1', status: STATUS.needs, onScreen: true }), true);
  assert.equal(skips.skips({ tabId: 't1', key: 'needs@1', status: STATUS.needs, onScreen: false }), false);
});

test('a closed terminal is forgotten', () => {
  const skips = inViewSkips();
  skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, onScreen: true });
  skips.forget('t1');
  assert.equal(skips.skips({ tabId: 't1', key: 'done@1', status: STATUS.done, onScreen: false }), false);
});
