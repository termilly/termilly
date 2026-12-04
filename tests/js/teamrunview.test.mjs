// Tests for run views (src/Termilly.Desktop/wwwroot/js/teamrunview.js): runs in windows of their own (js/teamrunwindows.js)
// each keep a view of their own, so windows side by side show distinct runs, each as picked there, and the main window's
// run page keeps its own as before.
// Run with: node --test tests/js/teamrunview.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewOf, ownView, RUN_VIEW } from '../../src/Termilly.Desktop/wwwroot/js/teamrunview.js';

test('runs on the main window page share its one view, as before', () => {
  assert.equal(viewOf('a'), viewOf('b'));
});

test('two runs in windows of their own each have a view of their own, apart from the page', () => {
  ownView('a', true);
  ownView('b', true);
  const [a, b, page] = [viewOf('a'), viewOf('b'), viewOf('page')];
  assert.notEqual(a, b);
  assert.notEqual(a, page);
  assert.notEqual(b, page);
  a.mode = RUN_VIEW.line;
  a.run = 'a';
  b.run = 'b';
  assert.equal(viewOf('b').mode, RUN_VIEW.map, 'what is picked in one window stays there');
  assert.equal(viewOf('page').mode, RUN_VIEW.map);
  assert.deepEqual([viewOf('a').run, viewOf('b').run], ['a', 'b'], 'each window draws its own run');
  ownView('a', false);
  ownView('b', false);
});

test('opened again while its window is up, a run keeps the view it has there', () => {
  ownView('a', true);
  viewOf('a').mode = RUN_VIEW.line;
  ownView('a', true);
  assert.equal(viewOf('a').mode, RUN_VIEW.line);
  ownView('a', false);
});

test('a run whose window shut is drawn in the page view again', () => {
  ownView('a', true);
  ownView('a', false);
  assert.equal(viewOf('a'), viewOf('page'));
});
