// Tests for the count circles (css/teams.css): Needs you's yellow .tm-need, Done's green .tm-done and
// Errors' red .tm-error.
// Their numbers are black on dark themes and white on light ones, and sit centred in the circle.
// Run with: node --test tests/js/countcircles.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const cssOf = (name) => readFile(new URL(`../../src/Termilly.Desktop/wwwroot/css/${name}`, import.meta.url), 'utf8');
const escape = (selector) => selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The body of the first rule whose selector list is exactly `selector`. */
const ruleOf = (css, selector) => css.match(new RegExp(`(?:^|\\n)\\s*${escape(selector)} \\{([^}]*)\\}`))?.[1] ?? '';

test('dark themes write black on the yellow, green and red fills, light themes white', async () => {
  const base = await cssOf('base.css');
  const dark = ruleOf(base, ':root');
  const light = ruleOf(base, ':root[data-theme="light"]');
  assert.match(dark, /--on-attention: #000;/);
  assert.match(dark, /--on-ok: #000;/);
  assert.match(dark, /--on-danger: #000;/);
  assert.match(light, /--on-attention: #fff;/);
  assert.match(light, /--on-ok: #fff;/);
  assert.match(light, /--on-danger: #fff;/);
});

test('Needs you numbers use the attention ink, Done numbers the ok ink, Errors numbers the danger ink', async () => {
  const teams = await cssOf('teams.css');
  assert.match(ruleOf(teams, '.tm-need, .tm-done, .tm-error'), /color: var\(--on-attention\);/);
  assert.doesNotMatch(ruleOf(teams, '.tm-need, .tm-done, .tm-error'), /color: #000/);
  assert.match(ruleOf(teams, '.tm-error'), /background: var\(--danger\); color: var\(--on-danger\);/);
  assert.match(ruleOf(teams, '.tm-done'), /color: var\(--on-ok\);/);
});

// Where the pixels land is checked on the real engines by tests/e2e/count-circles.e2e.mjs.
test('the line height puts digits one cap high in the middle of the circle', async () => {
  const { countLineHeight, COUNT_CIRCLE_PX } = await import('../../src/Termilly.Desktop/wwwroot/js/countcircles.js');
  // An engine that centres the font's box: the baseline sits `low` px below the line's middle, whatever its height.
  for (const [cap, low] of [[7, 2.5], [6.4, 1], [7.3, -0.5]]) {
    const baselineAt = line => line / 2 + low;
    const line = countLineHeight(cap, baselineAt(COUNT_CIRCLE_PX));
    const digitsMiddle = baselineAt(line) - cap / 2;
    assert.equal(Math.round(digitsMiddle * 1000) / 1000, COUNT_CIRCLE_PX / 2);
  }
});

test('of the line heights tried, the one whose snapped baseline lands nearest wins', async () => {
  const { nearestLine } = await import('../../src/Termilly.Desktop/wwwroot/js/countcircles.js');
  // An engine that floors the half-leading to whole pixels (Chromium does, for a 10px font 13px tall).
  const baselineFor = line => Math.floor((line - 13) / 2) + 10;
  assert.equal(nearestLine([14, 14.5, 15, 15.5, 16], baselineFor, 11.5), 15);
  assert.equal(nearestLine([14, 14.5, 15], baselineFor, 10), 14);
});

test('once measured, the circles take the worked-out line height; the tick keeps the grid', async () => {
  const teams = await cssOf('teams.css');
  const rule = ruleOf(teams, ':root[data-count-centre="measured"] :is(.tm-need, .tm-done:not([role="img"]), .tm-error)');
  assert.match(rule, /line-height: var\(--count-line\);/);
  assert.match(rule, /display: inline-block;/);
  assert.match(rule, /text-align: center;/);
});

test('a circle leans back by half its first digit\'s left bearing less its last digit\'s right one', async () => {
  const { countCircleHtml, COUNT_KIND } = await import('../../src/Termilly.Desktop/wwwroot/js/countcircles.js');
  assert.equal(countCircleHtml(COUNT_KIND.needs, 12, '12 need you'),
    '<span class="tm-need" style="--count-shift: calc((var(--count-lsb-1, 0px) - var(--count-rsb-2, 0px)) / 2)" title="12 need you">12</span>');
  assert.equal(countCircleHtml(COUNT_KIND.done, 7), '<span class="tm-done" style="--count-shift: calc((var(--count-lsb-7, 0px) - var(--count-rsb-7, 0px)) / 2)">7</span>');
  const teams = await cssOf('teams.css');
  const rule = ruleOf(teams, ':root[data-count-centre="measured"] :is(.tm-need, .tm-done:not([role="img"]), .tm-error)');
  // Ink right of the middle (a positive shift) takes padding from the left and gives it to the right.
  assert.match(rule, /padding: 0 calc\(4px \+ var\(--count-shift, 0px\)\) 0 calc\(4px - var\(--count-shift, 0px\)\);/);
});

test('every circle has its number in the measured middle: none is nudged off it, the notification center\'s tabs\' neither', async () => {
  const inbox = await cssOf('inbox.css');
  assert.doesNotMatch(inbox, /--count-nudge/);
  assert.doesNotMatch(await cssOf('teams.css'), /--count-nudge/);
  assert.doesNotMatch(inbox, /\.inbox-tabs \.tm-(?:need|done|error)[^{}]*[{][^}]*(?:top|padding):/);
});

test('a title bar button\'s count is the same circle: its size, ink and centring, placed at the button\'s corner', async () => {
  const read = async path => (await import('node:fs')).readFileSync(new URL(`../../src/Termilly.Desktop/wwwroot/${path}`, import.meta.url), 'utf8');
  const html = await read('index.html');
  assert.equal(html.match(/class="tool-count[^"]*"/g).length, 2);
  assert.equal(html.match(/class="tool-count tm-need"/g).length, 2);
  // Only where it sits is its own: no size, font or ink that could differ from the other circles'.
  assert.equal(ruleOf(await cssOf('inbox.css'), '.tool-count').trim(), 'position: absolute; top: 2px; right: 1px;');
  for (const file of ['js/inbox.js', 'js/scheduleswindow.js']) assert.match(await read(file), /setCountCircle\(/);
  // An empty count stays out of sight: the circles' display rule weighs more than a plain [hidden] one.
  assert.equal(ruleOf(await cssOf('inbox.css'), '.tool-count[hidden]').trim(), 'display: none !important;');
  // Schedules' count is on the accent, whose ink the theme works out.
  assert.match(ruleOf(await cssOf('inbox.css'), '#schedules-button .tool-count'), /background: var\(--accent\); color: var\(--on-accent\);/);
});

test('a count that ends in a sign (9+) leans by its digit alone', async () => {
  const { countShift } = await import('../../src/Termilly.Desktop/wwwroot/js/countcircles.js');
  assert.equal(countShift('9+'), 'calc((var(--count-lsb-9, 0px) - 0px) / 2)');
  assert.equal(countShift('12'), 'calc((var(--count-lsb-1, 0px) - var(--count-rsb-2, 0px)) / 2)');
});

test('without a page to measure, nothing is switched', async () => {
  const { applyCountCentre, COUNT_CENTRE_ATTR } = await import('../../src/Termilly.Desktop/wwwroot/js/countcircles.js');
  const attrs = new Map();
  const doc = /** @type {any} */ ({ body: null, documentElement: { setAttribute: (k, v) => attrs.set(k, v) } });
  applyCountCentre(doc);
  assert.equal(attrs.has(COUNT_CENTRE_ATTR), false);
});
