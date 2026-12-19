// Tests for the two status bars' switches (js/statusbarrules.js): the window's (Settings › Appearance › Layout) and the
// terminals' (Settings › Terminal), each on its own.
// Run with: node --test tests/js/statusbarrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { windowBarShown, terminalBarsShown, limitsShown } = await import('../../src/Termilly.Desktop/wwwroot/js/statusbarrules.js');

const settings = (windowStatusBar, statusBar) => ({ interface: { windowStatusBar }, terminal: { statusBar } });

test('both bars are on until switched off', () => {
  assert.equal(windowBarShown({ interface: {}, terminal: {} }), true);
  assert.equal(terminalBarsShown({ interface: {}, terminal: {} }), true);
});

test('the terminals\' switch leaves the window\'s bar alone, and the other way round', () => {
  assert.equal(windowBarShown(settings(true, false)), true);
  assert.equal(terminalBarsShown(settings(true, false)), false);
  assert.equal(windowBarShown(settings(false, true)), false);
  assert.equal(terminalBarsShown(settings(false, true)), true);
});

test('the plan\'s limits are read while either bar shows them', () => {
  assert.equal(limitsShown(settings(true, false)), true);
  assert.equal(limitsShown(settings(false, true)), true);
  assert.equal(limitsShown(settings(false, false)), false);
});

test('the window bar follows its own switch, and Layout has it', () => {
  const read = path => fs.readFileSync(new URL(`../../src/Termilly.Desktop/wwwroot/js/${path}`, import.meta.url), 'utf8');
  assert.match(read('windowbar.js'), /bar\.hidden = !windowBarShown\(state\.settings\);/);
  assert.match(read('settings/appearancelayout.js'), /toggle\('interface\.windowStatusBar'\)/);
  const cs = fs.readFileSync(new URL('../../src/Termilly.App/Settings/SettingGroups.cs', import.meta.url), 'utf8');
  assert.match(cs, /public bool WindowStatusBar \{ get; init; \} = true;/);
});

test('a terminal speaks for itself, branch and limits, in a window of its own or while the window bar is off', async () => {
  const { noWindowBarFor } = await import('../../src/Termilly.Desktop/wwwroot/js/statusbarrules.js');
  assert.equal(noWindowBarFor({ detached: false }, settings(true, true)), false);
  assert.equal(noWindowBarFor({ detached: true }, settings(true, true)), true);
  assert.equal(noWindowBarFor({ detached: false }, settings(false, true)), true);
  const read = fs.readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/js/statusbar.js', import.meta.url), 'utf8');
  assert.match(read, /ownWindow: noWindowBarFor\(tab, state\.settings\)/);
  assert.match(read, /const ownLimits = \(tab, kind\) => noWindowBarFor\(tab, state\.settings\) \|\|/);
});
