// Tests for the Quick bar's saved buttons (src/Termilly.Desktop/wwwroot/js/store.js restore): what a new setup starts with and
// what one from before the Quick bar (below 1.11.0) gets, the same; one saved since is left as it is; snippets were on it once and aren't any more, so theirs go and the others stay.
// Run with: node --test tests/js/quickbarsaved.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { state, restore, QUICK_KIND } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');

/** One of every kind there is. */
const KEPT = [
  { kind: 'tool', id: 'snippets-button' }, { kind: 'profile', id: 'claude', ws: 'A' }, { kind: 'history' }, { kind: 'discovered' }, { kind: 'layout' }, { kind: 'theme' }, { kind: 'usage' },
];

test('a new setup starts with the layout switch, Recently closed, Themes and Discovered', () => {
  assert.equal(restore(null), false);
  assert.deepEqual(state.quickBar.map(b => b.kind), ['layout', 'history', 'theme', 'discovered']);
});

test('a setup from before the Quick bar (an upgrade to 1.11.0) gets the same four as a new one', () => {
  restore({ version: 1, workspaces: [] });
  assert.deepEqual(state.quickBar.map(b => b.kind), ['layout', 'history', 'theme', 'discovered']);
});

test('a Quick bar saved since is never filled again, even with two buttons or none', () => {
  restore({ version: 1, workspaces: [], quickBar: [{ kind: 'history' }, { kind: 'discovered' }] });
  assert.deepEqual(state.quickBar.map(b => b.kind), ['history', 'discovered']);
  restore({ version: 1, workspaces: [], quickBar: [] });
  assert.deepEqual(state.quickBar, []);
});

test('snippets aren\'t a kind of Quick bar button', () => {
  assert.deepEqual(Object.values(QUICK_KIND).sort(), KEPT.map(b => b.kind).sort());
});

test('a saved snippet button goes; the others keep their order and where they open', () => {
  const snippet = { kind: 'snippet', id: 'Say hello', scope: 'global' };
  restore({ version: 1, workspaces: [], quickBar: [KEPT[0], snippet, ...KEPT.slice(1), { ...snippet, id: 'Build' }] });
  assert.deepEqual(state.quickBar, KEPT);
});

test('a row that only had snippets is empty, not back to what it starts with', () => {
  restore({ version: 1, workspaces: [], quickBar: [{ kind: 'snippet', id: 'Say hello' }] });
  assert.deepEqual(state.quickBar, []);
});
