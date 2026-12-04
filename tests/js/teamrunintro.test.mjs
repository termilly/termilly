// Tests for a run's title and description over its Map and Line (src/Termilly.Desktop/wwwroot/js/teamviews.js):
// both views say what the run is about, the goal only when it says more than the title.
// Run with: node --test tests/js/teamrunintro.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { drawMap, drawLine } = await import('../../src/Termilly.Desktop/wwwroot/js/teamviews.js');

/** @param {string} name @param {string} goal @param {string} [id] */
const runOf = (name, goal, id = 'r1') => /** @type {any} */ ({ id, name, goal, members: [], tasks: [], messages: [] });
const canvasEl = () => ({ clientWidth: 800, clientHeight: 400, appendChild() {} });
/** An element that keeps what's drawn in it and, as a browser does, makes a new goal box, scrolled to its top, each time. */
const host = () => {
  /** @type {any} */ let goal = null;
  let html = '';
  return /** @type {any} */ ({
    get innerHTML() { return html; },
    set innerHTML(drawn) {
      html = drawn;
      const run = /tm-intro-goal" data-run="([^"]*)"/.exec(drawn)?.[1];
      goal = run === undefined ? null : { scrollTop: 0, dataset: { run } };
    },
    querySelector: (/** @type {string} */ s) => (s === '.tm-intro-goal' ? goal : canvasEl()),
  });
};

const views = [['Map', (/** @type {any} */ el, /** @type {any} */ run) => drawMap(el, run, 0, false)], ['Line', drawLine]];

for (const [view, draw] of views) {
  test(`${view} keeps where the goal was scrolled through a redraw of the same run, not another's`, () => {
    const el = host();
    const long = `Do it\n${'and more\n'.repeat(20)}`;
    draw(el, runOf('Do it', long));
    el.querySelector('.tm-intro-goal').scrollTop = 40;
    draw(el, runOf('Do it', long));
    assert.equal(el.querySelector('.tm-intro-goal').scrollTop, 40);
    draw(el, runOf('Do it', long, 'r2'));
    assert.equal(el.querySelector('.tm-intro-goal').scrollTop, 0);
  });

  test(`${view} shows the run's title and its goal`, () => {
    const el = host();
    draw(el, runOf('Show the title', 'Show the title.\nAnd the <goal> under it'));
    assert.match(el.innerHTML, /<div class="tm-intro"><div class="tm-intro-title">Show the title<\/div>/);
    assert.match(el.innerHTML, /<div class="tm-intro-goal" data-run="r1">And the &lt;goal&gt; under it<\/div>/);
  });

  test(`${view} says the title once: the goal's first line, when it is the title, is not repeated`, () => {
    const el = host();
    draw(el, runOf('The Goal Page - Teams', 'The Goal Page - Teams:\nShow the original title'));
    assert.match(el.innerHTML, /<div class="tm-intro-goal" data-run="r1">Show the original title<\/div>/);
    assert.equal(el.innerHTML.split('The Goal Page - Teams').length, 2);
  });

  test(`${view} shows a long title in full, once, though the run's name is cut short`, () => {
    const long = 'Show the whole title of a To do task that is longer than a run name';
    const el = host();
    draw(el, runOf(long.slice(0, 48).trimEnd(), `${long}:\nAnd what to do`));
    assert.match(el.innerHTML, new RegExp(`<div class="tm-intro-title">${long}</div>`));
    assert.match(el.innerHTML, /data-run="r1">And what to do<\/div>/);
  });

  test(`${view} shows the whole goal under a title it doesn't start with`, () => {
    const el = host();
    draw(el, runOf('Other', 'Fix the bar\nand the menu'));
    assert.match(el.innerHTML, /<div class="tm-intro-title">Other<\/div>/);
    assert.match(el.innerHTML, /data-run="r1">Fix the bar\nand the menu<\/div>/);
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

test('a long title wraps rather than hiding its end', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/teams.css', import.meta.url), 'utf8');
  const rule = css.match(/\.tm-intro-title \{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /overflow-wrap: anywhere/);
  assert.doesNotMatch(rule, /nowrap|overflow: hidden|text-overflow/);
});
