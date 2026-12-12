// Tests for the model picker's effort slider (src/Termilly.Desktop/wwwroot/js/effortslider.js): a stop per level, the
// ends and the current level named, picked by a click on the rail or the arrow keys.
// Run with: node --test tests/js/effortslider.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { effortSliderHtml, effortAt, stepEffort } = await import('../../src/Termilly.Desktop/wwwroot/js/effortslider.js');
const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];

test('the slider names its ends and the current level, the current one on top too', () => {
  const html = effortSliderHtml({ levels: LEVELS, current: 'high', disabled: false });
  assert.match(html, /<b>Effort<\/b><span class="effort-value">High<\/span>/);
  assert.match(html, /role="slider"/);
  assert.match(html, /aria-valuenow="2"/);
  assert.match(html, /aria-valuetext="High"/);
  const labels = [...html.matchAll(/<span class="effort-label[^"]*"[^>]*>([^<]+)</g)].map(m => m[1]);
  assert.deepEqual(labels, ['Low', 'High', 'Max']);
  assert.equal([...html.matchAll(/class="effort-stop( on)?"/g)].length, 5);
  assert.equal([...html.matchAll(/class="effort-stop on"/g)].length, 3);
});

test('before the agent says its effort, the slider shows no level picked', () => {
  const html = effortSliderHtml({ levels: LEVELS, current: null, disabled: false });
  assert.match(html, /<span class="effort-value"><\/span>/);
  assert.doesNotMatch(html, /effort-knob/);
  assert.doesNotMatch(html, /aria-valuenow/);
  assert.deepEqual([...html.matchAll(/<span class="effort-label[^"]*"[^>]*>([^<]+)</g)].map(m => m[1]), ['Low', 'Max']);
});

test('while the agent works the slider can’t be moved, and says why', () => {
  const html = effortSliderHtml({ levels: LEVELS, current: 'low', disabled: true, title: 'Claude is working.' });
  assert.match(html, /aria-disabled="true"/);
  assert.match(html, /title="Claude is working\."/);
});

test('a click on the rail picks the nearest level', () => {
  assert.equal(effortAt(LEVELS, 0), 'low');
  assert.equal(effortAt(LEVELS, 0.6), 'high');
  assert.equal(effortAt(LEVELS, 0.7), 'xhigh');
  assert.equal(effortAt(LEVELS, 1.4), 'max');
  assert.equal(effortAt(LEVELS, -1), 'low');
});

test('the arrow keys step one level and stop at the ends; with none picked they start from the middle', () => {
  assert.equal(stepEffort(LEVELS, 'high', 1), 'xhigh');
  assert.equal(stepEffort(LEVELS, 'max', 1), 'max');
  assert.equal(stepEffort(LEVELS, 'low', -1), 'low');
  assert.equal(stepEffort(LEVELS, null, 1), 'high');
});
