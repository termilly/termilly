// Tests for where Minimal's floating dock is drawn (src/Termilly.Desktop/wwwroot/css/minimal.css): centred on whole
// pixels on every edge, shown or sliding away. On half a pixel every icon in it blurs.
// Run with: node --test tests/js/dockcss.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/minimal.css', import.meta.url), 'utf8');

test('the dock is centred on whole pixels on every edge', () => {
  const rules = css.split('\n').filter(line => /^\.dock(\.tucked)?\[data-side="[a-z]+"\] \{/.test(line));
  assert.equal(rules.length, 8, 'four edges, shown and tucked');
  for (const rule of rules) {
    assert.doesNotMatch(rule, /50%/, rule);
    if (!rule.startsWith('.dock.tucked')) assert.ok(rule.includes('left: var(--mid);') || rule.includes('top: var(--mid);'), rule);
    assert.match(rule, /transform: translate[XY]?\([^;]*var\(--back\)/, rule);
  }
  assert.ok(css.includes('.dock { --mid: 50%; --back: -50%; }'), 'where round() is missing');
  assert.ok(css.includes('@supports (left: round(50%, 1px)) { .dock { --mid: round(50%, 1px); --back: round(-50%, 1px); } }'));
});
