// Tests for the model picker's effort slider (src/Termilly.Desktop/wwwroot/js/effortslider.js): a stop per level, the
// ends and the current level named, picked by a click on the rail or the arrow keys.
// Run with: node --test tests/js/effortslider.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { effortSliderHtml, effortAt, stepEffort, wireEffortSlider } = await import('../../src/Termilly.Desktop/wwwroot/js/effortslider.js');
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

/** A slider as the page has it: its rail 100px wide from x=0, and what each part shows. */
function fakeSlider({ disabled = false } = {}) {
  const parts = { '.effort-track': { innerHTML: '', getBoundingClientRect: () => ({ left: 0, width: 100 }) }, '.effort-labels': { innerHTML: '' }, '.effort-value': { textContent: '' } };
  const on = /** @type {Record<string, Function>} */ ({});
  const attrs = /** @type {Record<string, string>} */ (disabled ? { 'aria-disabled': 'true' } : {});
  return {
    parts, attrs,
    addEventListener: (/** @type {string} */ type, /** @type {Function} */ fn) => { on[type] = fn; },
    querySelector: (/** @type {keyof typeof parts} */ sel) => parts[sel],
    getAttribute: (/** @type {string} */ k) => attrs[k] ?? null,
    setAttribute: (/** @type {string} */ k, /** @type {string} */ v) => { attrs[k] = v; },
    fire: (/** @type {string} */ type, x = 0) => on[type]({ clientX: x, button: 0, pointerId: 1 }),
  };
}

test('dragged, the slider shows the level under the pointer and picks it only when let go', () => {
  const slider = fakeSlider();
  const picks = /** @type {string[]} */ ([]);
  wireEffortSlider(/** @type {any} */ (slider), { levels: LEVELS, current: 'low', onPick: level => picks.push(level) });
  slider.fire('pointerdown', 30);
  slider.fire('pointermove', 74);
  assert.equal(slider.parts['.effort-value'].textContent, 'Extra high');
  assert.equal(/** @type {any} */ (slider).ariaValueNow, '3');
  assert.match(slider.parts['.effort-track'].innerHTML, /effort-knob" style="left:75%/);
  assert.match(slider.parts['.effort-labels'].innerHTML, /current[^>]*>Extra high/);
  assert.deepEqual(picks, []);
  slider.fire('pointerup');
  assert.deepEqual(picks, ['xhigh']);
  slider.fire('pointermove', 100); // let go: moving no longer changes it
  assert.equal(slider.parts['.effort-value'].textContent, 'Extra high');
});

test('let go on the level it runs at, cancelled, or disabled, the slider picks nothing', () => {
  const picks = /** @type {string[]} */ ([]);
  const same = fakeSlider();
  wireEffortSlider(/** @type {any} */ (same), { levels: LEVELS, current: 'high', onPick: level => picks.push(level) });
  same.fire('pointerdown', 50);
  same.fire('pointerup');
  const cancelled = fakeSlider();
  wireEffortSlider(/** @type {any} */ (cancelled), { levels: LEVELS, current: 'high', onPick: level => picks.push(level) });
  cancelled.fire('pointerdown', 100);
  cancelled.fire('pointercancel');
  assert.equal(cancelled.parts['.effort-value'].textContent, 'High');
  cancelled.fire('pointerup');
  const disabled = fakeSlider({ disabled: true });
  wireEffortSlider(/** @type {any} */ (disabled), { levels: LEVELS, current: 'high', onPick: level => picks.push(level) });
  disabled.fire('pointerdown', 0);
  disabled.fire('pointerup');
  assert.equal(disabled.parts['.effort-value'].textContent, '');
  assert.deepEqual(picks, []);
});

test('a drag cancelled before the agent said its effort goes back to no level shown', () => {
  const slider = fakeSlider();
  wireEffortSlider(/** @type {any} */ (slider), { levels: LEVELS, current: null, onPick: () => assert.fail('picked') });
  slider.fire('pointerdown', 100);
  assert.equal(slider.parts['.effort-value'].textContent, 'Max');
  slider.fire('pointercancel');
  assert.equal(slider.parts['.effort-value'].textContent, '');
  assert.doesNotMatch(slider.parts['.effort-track'].innerHTML, /effort-knob/);
});

test('a slider that sets one model among several says which, after its name', () => {
  assert.match(effortSliderHtml({ levels: LEVELS, current: 'high', disabled: false, of: 'Sonnet 5.5' }),
    /<b>Effort<\/b><span class="effort-of">for Sonnet 5\.5<\/span><span class="effort-value">High<\/span>/);
});
