// Tests for what Implement's window is opened on (src/Termilly.Desktop/wwwroot/js/implementsource.js).
// Run with: node --test tests/js/implementsource.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { sourceOfIssues } = await import(`${js}implementsource.js`);

const issue = (/** @type {number} */ number, state_ = 'OPEN') => ({ number, title: `Issue ${number}`, url: '', labels: [], comments: 0, state: state_ });

test('of several issues, a closed one is left out and says why', () => {
  Object.assign(state, { workspaces: [{ id: 'A', name: 'A', color: 0, cwd: 'D:/a', tasks: [] }], activeId: 'A' });
  const source = sourceOfIssues([issue(1), issue(2, 'CLOSED'), issue(3)], { root: 'D:/a', repo: 'o/r', defaultBranch: 'main' });
  assert.deepEqual(source.items.map(item => item.number), [1, 3]);
  assert.deepEqual(source.out.map(item => [item.number, item.why]), [[2, 'Closed']]);
});
