// Tests for the count circles (css/teams.css): Needs you's yellow .tm-need and Done's green .tm-done.
// Their numbers are black on dark themes and white on light ones, and sit centred in the circle.
// Run with: node --test tests/js/countcircles.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const cssOf = (name) => readFile(new URL(`../../src/Termilly.Desktop/wwwroot/css/${name}`, import.meta.url), 'utf8');
const escape = (selector) => selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The body of the first rule whose selector list is exactly `selector`. */
const ruleOf = (css, selector) => css.match(new RegExp(`(?:^|\\n)\\s*${escape(selector)} \\{([^}]*)\\}`))?.[1] ?? '';

test('dark themes write black on the yellow and green fills, light themes white', async () => {
  const base = await cssOf('base.css');
  const dark = ruleOf(base, ':root');
  const light = ruleOf(base, ':root[data-theme="light"]');
  assert.match(dark, /--on-attention: #000;/);
  assert.match(dark, /--on-ok: #000;/);
  assert.match(light, /--on-attention: #fff;/);
  assert.match(light, /--on-ok: #fff;/);
});

test('Needs you numbers use the attention ink, Done numbers the ok ink', async () => {
  const teams = await cssOf('teams.css');
  assert.match(ruleOf(teams, '.tm-need, .tm-done'), /color: var\(--on-attention\);/);
  assert.doesNotMatch(ruleOf(teams, '.tm-need, .tm-done'), /color: #000/);
  assert.match(ruleOf(teams, '.tm-done'), /color: var\(--on-ok\);/);
});

test('numbers are centred on their digits, not on the font line', async () => {
  const teams = await cssOf('teams.css');
  const supports = teams.match(/@supports \(text-box: trim-both cap alphabetic\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
  const rule = ruleOf(supports, '.tm-need, .tm-done:not([role="img"])');
  assert.match(rule, /text-box: trim-both cap alphabetic;/);
  // The digits' box is one cap high; equal padding above and below puts it in the middle of the 16px circle.
  assert.match(rule, /padding: calc\(\(16px - 1cap\) \/ 2\) 4px;/);
  assert.match(rule, /box-sizing: border-box;/);
  assert.match(rule, /text-align: center;/);
});
