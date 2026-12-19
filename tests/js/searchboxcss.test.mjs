// Tests for the title bar's search box (src/Termilly.Desktop/wwwroot/css/titlebar.css): a button that opens the
// search, so it is drawn as the app's other clickable fills are (chips, css/base.css), with no field border.
// Run with: node --test tests/js/searchboxcss.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/titlebar.css', import.meta.url), 'utf8');
/** The declarations of the rule for exactly this selector. @param {string} selector */
const rule = selector => {
  const start = css.indexOf(`\n${selector} {`);
  assert.ok(start >= 0, selector);
  return css.slice(start, css.indexOf('}', start));
};

test('the search box takes the chips\' fill and corners, and no border', () => {
  const box = rule('.searchbox');
  assert.match(box, /background: var\(--chip\);/);
  assert.match(box, /border-radius: 7px;/);
  assert.match(box, /border: 1px solid transparent;/);
});

test('hovered, it takes the chips\' hover fill', () => {
  assert.match(rule('.searchbox:hover'), /background: var\(--chip-hover\);/);
});

test('its label is in the muted text colour, readable on the fill (the faint one fell below 4.5:1 in Light)', () => {
  assert.match(rule('.searchbox'), /color: var\(--muted\);/);
});
