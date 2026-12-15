// Tests for what's in a workspace out of sight (src/Termilly.Desktop/wwwroot/js/workspacelayer.js).
// Run with: node --test tests/js/workspacelayer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inHiddenWorkspace } from '../../src/Termilly.Desktop/wwwroot/js/workspacelayer.js';

const inLayer = (active, parentId) => /** @type {any} */ ({
  closest: () => ({ classList: { contains: name => name === 'active' && active }, parentElement: { id: parentId } }),
});

test('a terminal in a workspace behind another is out of sight; in the one in front it isn\'t', () => {
  assert.equal(inHiddenWorkspace(inLayer(false, 'workspace')), true);
  assert.equal(inHiddenWorkspace(inLayer(true, 'workspace')), false);
});

test('a layer lent to a team run\'s page shows there, and a window of its own has no layer', () => {
  assert.equal(inHiddenWorkspace(inLayer(false, 'run-page')), false);
  assert.equal(inHiddenWorkspace(/** @type {any} */ ({ closest: () => null })), false);
});
