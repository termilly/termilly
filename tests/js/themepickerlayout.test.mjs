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

test('Layout has the zoom, the three brightnesses, Distance between panels, Full outline and Panel animations', () => {
  const { html } = LAYOUT_TAB;
  for (const part of ['zoom-out', 'zoom-in', 'data-setting="interface.panelGaps"', 'data-setting="interface.fullPaneOutline"', 'data-setting="interface.layoutAnimation"']) assert.ok(html.includes(part), part);
  assert.match(html, /<span class="thp-opt-name">Distance between panels<\/span>/);
  for (const key of ['interface.textBrightness', 'terminal.textBrightness', 'agents.textBrightness']) {
    assert.ok(html.includes(`data-bright-range="${key}"`), key);
  }
  assert.match(html, /data-needs="!interface.panelGaps"[^>]*>\s*<span class="thp-opt-name">Full outline/);
});

test('a slider sets a font\'s brightness in tenths, within the steps', () => {
  state.settings.terminal = { ...state.settings.terminal, textBrightness: 0 };
  const slider = value => ({
    value: String(value), dataset: { brightRange: 'terminal.textBrightness' }, style: { setProperty() {} }, min: String(BRIGHTNESS.min), max: String(BRIGHTNESS.max),
    nextElementSibling: { textContent: '' }, matches: s => s === 'input[data-bright-range]',
  });
  LAYOUT_TAB.input(slider(1.5));
  assert.equal(state.settings.terminal.textBrightness, 1.5);
  const moved = slider(BRIGHTNESS.min - 4);
  LAYOUT_TAB.input(moved);
  assert.equal(state.settings.terminal.textBrightness, BRIGHTNESS.min);
  assert.equal(moved.nextElementSibling.textContent, `Softer ${-BRIGHTNESS.min}`);
});
