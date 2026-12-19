// Tests for the GitHub issue icon (ICONS.issue in src/Termilly.Desktop/wwwroot/js/ui.js): a circle with a dot, as the Git
// window shows an open issue, and the one To do's Create GitHub issue uses instead of the branch.
// Run with: node --test tests/js/issueicon.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { ICONS } = await import('../../src/Termilly.Desktop/wwwroot/js/ui.js');
const { stateIconHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/gitissues.js');

const TODO_PANEL = new URL('../../src/Termilly.Desktop/wwwroot/js/todopanel.js', import.meta.url);

/** An icon's circles, by centre and radius, in order: the ring first, then the dot. */
const circles = (/** @type {string} */ svg) => [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map(m => m.slice(1).join(' '));

test('the issue icon is the Git window\'s open-issue glyph: a ring and a dot of the same size', () => {
  assert.ok(ICONS.issue, 'ICONS.issue exists');
  const gitWindow = circles(stateIconHtml(false));
  assert.equal(gitWindow.length, 2);
  assert.deepEqual(circles(ICONS.issue), gitWindow);
  assert.match(ICONS.issue, /r="1\.5" fill="currentColor"/);
  assert.notEqual(ICONS.issue, ICONS.git);
});

test('To do\'s Create GitHub issue shows the issue icon', async () => {
  const source = await readFile(TODO_PANEL, 'utf8');
  const uses = source.split('\n').filter(line => line.includes('Create GitHub issue') && line.includes('ICONS.'));
  assert.ok(uses.length >= 2, 'the button and the menu item');
  for (const line of uses) {
    assert.match(line, /ICONS\.issue/);
    assert.doesNotMatch(line, /ICONS\.git\b/);
  }
});
