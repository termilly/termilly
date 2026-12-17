// Tests for the terminal's scrollbar in panes.css (src/Termilly.Desktop/wwwroot/css): xterm hides it again a moment after
// the last scroll, so under the mouse a terminal with output to scroll through must show it, and one without must not.
// Run with: node --test tests/js/terminalscrollbar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/css/panes.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = selector => css.split('}').map(r => r.split('{')).find(([s]) => s?.replace(/\s+/g, ' ').trim() === selector)?.[1] ?? null;

test('the scrollbar shows while the mouse is over a terminal that has something to scroll', () => {
  const shown = rule('.pane-body.scrollable:hover .xterm .scrollbar.vertical');
  assert.match(shown ?? '', /opacity:\s*1\s*!important/);
});

test('a terminal with nothing to scroll still has none', () => {
  assert.match(rule('.pane-body:not(.scrollable) .xterm .scrollbar.vertical') ?? '', /display:\s*none/);
});
