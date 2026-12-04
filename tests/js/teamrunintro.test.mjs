// Tests for a run's title and description over its Map and Line (src/Termilly.Desktop/wwwroot/js/teamviews.js):
// both views say what the run is about, the goal only when it says more than the title.
// Run with: node --test tests/js/teamrunintro.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { drawMap, drawLine } = await import('../../src/Termilly.Desktop/wwwroot/js/teamviews.js');

/** @param {string} name @param {string} goal */
const runOf = (name, goal) => /** @type {any} */ ({ name, goal, members: [], tasks: [], messages: [] });
const canvasEl = () => ({ clientWidth: 800, clientHeight: 400, appendChild() {} });
/** An element that keeps what's drawn in it. */
const host = () => /** @type {any} */ ({ innerHTML: '', querySelector: () => canvasEl() });

const views = [['Map', (/** @type {any} */ el, /** @type {any} */ run) => drawMap(el, run, 0, false)], ['Line', drawLine]];

for (const [view, draw] of views) {
  test(`${view} shows the run's title and its goal`, () => {
    const el = host();
    draw(el, runOf('Show the title', 'Show the title.\nAnd the <goal> under it'));
    assert.match(el.innerHTML, /<div class="tm-intro"><div class="tm-intro-title">Show the title<\/div>/);
    assert.match(el.innerHTML, /<div class="tm-intro-goal">Show the title.\nAnd the &lt;goal&gt; under it<\/div>/);
  });

  test(`${view} shows the title alone when the goal says no more`, () => {
    const el = host();
    draw(el, runOf('Fix the bar', 'Fix the bar.'));
    assert.match(el.innerHTML, /<div class="tm-intro-title">Fix the bar<\/div>/);
    assert.doesNotMatch(el.innerHTML, /tm-intro-goal/);
  });
}

test('a long goal scrolls in its place: none of it is cut off', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/teams.css', import.meta.url), 'utf8');
  const rule = css.match(/\.tm-intro-goal \{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /overflow-y: auto/);
  assert.doesNotMatch(rule, /line-clamp|overflow: hidden|text-overflow/);
});
