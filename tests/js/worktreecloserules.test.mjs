// What becomes of an agent's worktree when its terminal closes (js/worktreecloserules.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ON_CLOSE, onClose, holds, asksFirst, parts, holdsMore } = await import('../../src/Termilly.Desktop/wwwroot/js/worktreecloserules.js');

const empty = { commits: 0, uncommitted: 0, ignored: 0, base: 'main', exists: true };
const at = { work: empty, workspaceOpen: true, inUse: false };

test('a worktree with nothing in it, or all of it merged, goes unasked', () => {
  assert.equal(onClose(at), ON_CLOSE.remove);
  assert.equal(onClose({ ...at, workspaceOpen: false }), ON_CLOSE.remove, 'also when its workspace closed');
});

test('one that holds changed files or commits is asked about', () => {
  assert.equal(onClose({ ...at, work: { ...empty, uncommitted: 2 } }), ON_CLOSE.ask);
  assert.equal(onClose({ ...at, work: { ...empty, commits: 1 } }), ON_CLOSE.ask);
});

test('one that holds only ignored files (a .env) is asked about too', () => {
  assert.equal(onClose({ ...at, work: { ...empty, ignored: 1 } }), ON_CLOSE.ask);
  assert.equal(onClose({ ...at, work: { ...empty, ignored: 1 }, workspaceOpen: false }), ON_CLOSE.keep);
});

test('it is kept, unasked, when its workspace closed, another terminal uses it, it is gone, or nothing is known', () => {
  assert.equal(onClose({ ...at, work: { ...empty, commits: 1 }, workspaceOpen: false }), ON_CLOSE.keep);
  assert.equal(onClose({ ...at, inUse: true }), ON_CLOSE.keep);
  assert.equal(onClose({ ...at, work: { ...empty, exists: false } }), ON_CLOSE.keep);
  assert.equal(onClose({ ...at, work: null }), ON_CLOSE.keep);
});

test('the question says what would be lost', () => {
  assert.equal(holds({ ...empty, uncommitted: 3, commits: 2 }), 'It has 3 changed files that are not committed and 2 commits that are not merged into main');
  assert.equal(holds({ ...empty, uncommitted: 1 }), 'It has 1 changed file that is not committed');
  assert.equal(holds({ ...empty, commits: 1, base: 'develop' }), 'It has 1 commit that is not merged into develop');
  assert.equal(holds({ ...empty, ignored: 2 }), 'It has 2 files git ignores');
  assert.equal(holds({ ...empty, uncommitted: 1, ignored: 1, commits: 1 }),
    'It has 1 changed file that is not committed, 1 file git ignores and 1 commit that is not merged into main');
});

test('closed by hand, it is asked about, but for one no prompt was sent in and nothing is in', () => {
  assert.equal(asksFirst({ work: empty, unnamed: false }), true);
  assert.equal(asksFirst({ work: empty, unnamed: true }), false);
  assert.equal(asksFirst({ work: { ...empty, uncommitted: 1 }, unnamed: true }), true);
  assert.equal(asksFirst({ work: { ...empty, exists: false }, unnamed: false }), false);
  assert.equal(asksFirst({ work: null, unnamed: false }), false);
});

test('each part says what goes with it, and is ticked at first only when nothing would be lost', () => {
  assert.deepEqual(parts({ ...empty, uncommitted: 3, ignored: 1, commits: 2 }), {
    folder: { says: 'Deletes 3 changed files that are not committed and 1 file git ignores.', ticked: false },
    branch: { says: 'Deletes 2 commits that are not merged into main.', ticked: false },
  });
  assert.deepEqual(parts(empty), {
    folder: { says: 'Nothing in it is uncommitted.', ticked: true }, branch: { says: 'It has no commits that main doesn’t have.', ticked: true },
  });
  assert.deepEqual([parts({ ...empty, commits: 1 }).folder.ticked, parts({ ...empty, commits: 1 }).branch.ticked], [false, false], 'work in either: nothing is ticked');
});

test('new work since the question was asked counts, whatever kind', () => {
  assert.equal(holdsMore(empty, empty), false);
  assert.equal(holdsMore({ ...empty, commits: 1 }, empty), true);
  assert.equal(holdsMore({ ...empty, ignored: 1 }, empty), true);
  assert.equal(holdsMore({ ...empty, uncommitted: 1 }, { ...empty, uncommitted: 2 }), false);
});
