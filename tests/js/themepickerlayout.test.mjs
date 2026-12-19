// The Quick bar Appearance picker's Layout tab (js/themepickerlayout.js): first, with the zoom, the three text
// brightnesses and the panels' gaps and outline.
// Run with: node --test tests/js/themepickerlayout.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { LAYOUT_TAB } = await import(`${js}/themepickerlayout.js`);
const { state } = await import(`${js}/store.js`);
const { BRIGHTNESS } = await import(`${js}/textbrightness.js`);
const read = file => readFileSync(new URL(`${js}/${file}`, import.meta.url), 'utf8');

test('the Quick bar button is Appearance, and Layout is its first tab', () => {
  assert.match(read('quickbar.js'), /const THEMES_LABEL = 'Appearance';/);
  assert.match(read('themepicker.js'), /const TABS = \[LAYOUT_TAB, THEMES_TAB, BACKGROUND_TAB\];/);
  assert.equal(LAYOUT_TAB.label, 'Layout');
});

test('Layout has the zoom, the three brightnesses, Gaps and Full outline', () => {
  const { html } = LAYOUT_TAB;
  for (const part of ['zoom-out', 'zoom-in', 'data-setting="interface.panelGaps"', 'data-setting="interface.fullPaneOutline"']) assert.ok(html.includes(part), part);
  for (const key of ['interface.textBrightness', 'terminal.textBrightness', 'agents.textBrightness']) {
    assert.ok(html.includes(`data-bright-value="${key}"`), key);
  }
  assert.match(html, /data-needs="!interface.panelGaps"[^>]*>\s*<span class="thp-opt-name">Full outline/);
});

test('- and + step a font\'s brightness, within the steps', () => {
  state.settings.terminal = { ...state.settings.terminal, textBrightness: 0 };
  const button = (key, by) => ({ closest: s => (s.includes('data-bright-key') ? { dataset: { brightKey: key, brightBy: String(by) } } : null) });
  assert.equal(LAYOUT_TAB.click(button('terminal.textBrightness', 1)), true);
  assert.equal(state.settings.terminal.textBrightness, 1);
  for (let i = 0; i < 9; i++) LAYOUT_TAB.click(button('terminal.textBrightness', -1));
  assert.equal(state.settings.terminal.textBrightness, BRIGHTNESS.min);
});
