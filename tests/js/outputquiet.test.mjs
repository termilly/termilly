// Tests for when a terminal's output counts as new (js/outputquiet.js): the grey dot in the sidebar.
// Run with: node --test tests/js/outputquiet.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { quiet, quietUntilFirstOutput, promptShown, isQuiet, START_LIMIT_MS, TYPED_QUIET_MS, QUIET_MS } = await import(`${js}/outputquiet.js`);
const source = name => fs.readFileSync(new URL(`${js}/${name}`, import.meta.url), 'utf8');

test('a starting shell stays quiet until its first prompt, however late it is spawned or its profile prints it', () => {
  const tab = {};
  quietUntilFirstOutput(tab);
  const lateSpawn = 10_000;
  assert.equal(isQuiet(tab, lateSpawn), true, 'its first output (a banner) is not new');
  const slowProfile = lateSpawn + 4_000;
  assert.equal(isQuiet(tab, slowProfile), true, 'nor its prompt, seconds later');
  promptShown(tab, slowProfile);
  assert.equal(isQuiet(tab, slowProfile + QUIET_MS - 1), true, 'nor the rest of the prompt line');
  assert.equal(isQuiet(tab, slowProfile + QUIET_MS), false, 'output after that is new');
});

test('a shell that never marks a prompt is quiet for the limit after its first output', () => {
  const tab = {};
  quietUntilFirstOutput(tab);
  assert.equal(isQuiet(tab, 5_000), true);
  assert.equal(isQuiet(tab, 5_000 + START_LIMIT_MS - 1), true);
  assert.equal(isQuiet(tab, 5_000 + START_LIMIT_MS), false);
});

test('a later prompt does not shorten a resize quiet, and a resize repaint is quiet for a while', () => {
  const tab = {};
  quiet(tab, QUIET_MS, 0);
  promptShown(tab, 0);
  assert.equal(isQuiet(tab, QUIET_MS - 1), true);
  assert.equal(isQuiet(tab, QUIET_MS), false);
});

test('a command Termilly types at the first prompt (the cd back over SSH) is not news', () => {
  assert.match(source('terminals.js'), /send\(PAGE\.input, \{ id: tab\.id, data: `\$\{command\}\\r` \}\);\r?\n\s*quiet\(tab, TYPED_QUIET_MS\);/);
  const tab = {};
  quiet(tab, TYPED_QUIET_MS, 0);
  assert.equal(isQuiet(tab, TYPED_QUIET_MS - 1), true);
});

test('the prompt mark ends a start; the sidebar asks on every output, in view or not', () => {
  assert.match(source('terminals.js'), /if \(mark === 'A' \|\| mark === 'B'\) promptShown\(tab\);/);
  assert.match(source('panes.js'), /const quietNow = isQuiet\(tab\);\s*if \(tab\.attention \|\| quietNow \|\| \(tab\.wsId === state\.activeId && !behindFocus\(tab\)\)\) return;/);
});
