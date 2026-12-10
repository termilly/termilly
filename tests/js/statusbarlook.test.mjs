// Every terminal's status bar looks the same (css/statusbar.css): the agent's Termilly view doesn't restyle it.
// Run with: node --test tests/js/statusbarlook.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/statusbar.css', import.meta.url), 'utf8');

test('no rule restyles the status bar itself for one kind of terminal or view', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean);
  const restyled = rules.filter(sel => /\.pane-statusbar(:not\(\[hidden\]\))?\s*$/.test(sel) && /compact-on|sb-agent|\.pane[.:]/.test(sel));
  assert.deepEqual(restyled, []);
});
