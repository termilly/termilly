// Tests for when a terminal's output counts as new (js/outputquiet.js): the grey dot in the sidebar.
// Run with: node --test tests/js/outputquiet.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { quiet, quietUntilFirstOutput, isQuiet, STARTING_QUIET_MS, QUIET_MS } = await import(`${js}/outputquiet.js`);

test('a starting shell stays quiet until its first output, however late the host spawns it', () => {
  const tab = {};
  quietUntilFirstOutput(tab);
  const lateSpawn = 10_000;
  assert.equal(isQuiet(tab, lateSpawn), true, 'its first prompt is not new');
  assert.equal(isQuiet(tab, lateSpawn + STARTING_QUIET_MS - 1), true, 'nor the rest of its start-up');
  assert.equal(isQuiet(tab, lateSpawn + STARTING_QUIET_MS), false, 'output after that is new');
});

test('a resize repaint is quiet for a while, then output counts again', () => {
  const tab = {};
  quiet(tab, QUIET_MS, 0);
  assert.equal(isQuiet(tab, QUIET_MS - 1), true);
  assert.equal(isQuiet(tab, QUIET_MS), false);
});

test('a resize while starting keeps the wait for the first output', () => {
  const tab = {};
  quietUntilFirstOutput(tab);
  quiet(tab, QUIET_MS, 0);
  assert.equal(isQuiet(tab, 60_000), true);
  assert.equal(isQuiet(tab, 60_000 + STARTING_QUIET_MS), false);
});

test('the sidebar asks on every output, so a first output in view still starts the countdown', async () => {
  const panes = (await import('node:fs')).readFileSync(new URL(`${js}/panes.js`, import.meta.url), 'utf8');
  assert.match(panes, /const quietNow = isQuiet\(tab\);\s*if \(tab\.wsId === state\.activeId \|\| tab\.attention \|\| quietNow\) return;/);
});
