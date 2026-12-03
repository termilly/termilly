// Tests for a team run's Resolve conflicts block (src/Termilly.Desktop/wwwroot/js/teamresolve.js, #113).
// Run with: node --test tests/js/teamresolve.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { resolveHtml, mergeHeld } = await import('../../src/Termilly.Desktop/wwwroot/js/teamresolve.js');

const run = (fields = {}) => ({
  baseBranch: 'main', teamBranch: 'team/x', check: 'npm test', resolve: null,
  summary: { merge: { ok: false, why: 'It conflicts with main', files: ['a.css', 'b.css'] } }, ...fields,
});

test('a summary whose merge conflicts names the files and offers Resolve conflicts', () => {
  const html = resolveHtml(run());
  assert.match(html, /<code>a\.css<\/code>, <code>b\.css<\/code>/);
  assert.match(html, /data-tm="resolveConflicts"[^>]*>Resolve conflicts</);
  assert.equal(mergeHeld(run()), false);
});

test('a merge that merges, or a failure that isn\'t a conflict, shows nothing', () => {
  assert.equal(resolveHtml(run({ summary: { merge: { ok: true, why: '' } } })), '');
  assert.equal(resolveHtml(run({ summary: { merge: { ok: false, why: 'another branch is checked out' } } })), '');
});

test('while it\'s being settled, the Git window opens again from here', () => {
  const html = resolveHtml(run({ resolve: { before: 'b', commit: null, checking: false, checkFailed: null } }));
  assert.match(html, /Open the Git window/);
  assert.match(html, /data-tm="mergeCommitted"/);
  assert.equal(mergeHeld(run({ resolve: { before: 'b', commit: null, checking: false, checkFailed: null } })), true);
  assert.equal(mergeHeld(run({ resolve: { before: 'b', commit: 'm', checking: false, checkFailed: null } })), false);
});

test('a failed check after the merge commit shows its output, holds Merge and offers Undo the merge commit', () => {
  const failed = run({ resolve: { before: 'b', commit: 'm', checking: false, checkFailed: '2 tests <failed>' } });
  const html = resolveHtml(failed);
  assert.match(html, /2 tests &lt;failed&gt;/);
  assert.match(html, /data-tm="undoMergeCommit"[^>]*>Undo the merge commit</);
  assert.equal(mergeHeld(failed), true);
  assert.equal(mergeHeld(run({ resolve: { before: 'b', commit: 'm', checking: true, checkFailed: null } })), true);
});
