// A Settings row's needs (js/settings/controls.js needsUnmet): all of the comma-separated needs, any of a need's
// '|'-separated choices. Text smoothing is greyed out while terminals are drawn by the graphics card.
// Run with: node --test tests/js/settingsneeds.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { needsUnmet } = await import(`${js}/settings/controls.js`);
const read = file => readFileSync(new URL(`${js}/${file}`, import.meta.url), 'utf8');
const SMOOTHING_NEEDS = '!terminal.gpuRendering|terminal.lowMemory';
const settings = values => key => values[key];

test('one need: on, or off with !', () => {
  assert.equal(needsUnmet('a', settings({ a: true })), false);
  assert.equal(needsUnmet('a', settings({ a: false })), true);
  assert.equal(needsUnmet('!a', settings({ a: true })), true);
});

test('comma: all of them, bar: any of them', () => {
  assert.equal(needsUnmet('a,b', settings({ a: true, b: false })), true);
  assert.equal(needsUnmet('a|b', settings({ a: false, b: true })), false);
  assert.equal(needsUnmet('a|b', settings({ a: false, b: false })), true);
});

test('Text smoothing only while the graphics card does not draw the terminals', () => {
  assert.match(read('settings/appearancetext.js'), new RegExp(`seg\\('terminal\\.textSmoothing'[^\\n]*needs: '${SMOOTHING_NEEDS.replace('|', '\\|')}'`));
  assert.equal(needsUnmet(SMOOTHING_NEEDS, settings({ 'terminal.gpuRendering': true, 'terminal.lowMemory': false })), true);
  assert.equal(needsUnmet(SMOOTHING_NEEDS, settings({ 'terminal.gpuRendering': false, 'terminal.lowMemory': false })), false);
  assert.equal(needsUnmet(SMOOTHING_NEEDS, settings({ 'terminal.gpuRendering': true, 'terminal.lowMemory': true })), false);
});
