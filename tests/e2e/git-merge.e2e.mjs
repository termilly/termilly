// Merge conflicts in the Git window (#113), end to end: a merge stopped on conflicts in two files opens with the merge
// bar; one conflict is settled with Keep these lines, the next file reached with Alt+Down and settled with Take both,
// one typed by hand; each settled file is staged; Commit the merge makes a merge commit. Then a second merge is
// aborted, which puts the branch back.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/gitmerge.js js/gitconflictview.js js/gitconflict.js src/Termilly.App/GitConflicts.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until, openGit, filesIn, openFile, confirm } from './gitsteps.mjs';

let repo;
let app;
let failed = false;
const read = name => fs.readFileSync(path.join(repo.path, name), 'utf8');

/** A test that marks the run failed (with a screenshot of the moment) when it throws. */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** Merges feature into main, which stops on conflicts (git says so with a failure). */
async function mergeFeature() {
  await repo.git('merge', 'feature').then(() => assert.fail('the merge should stop on conflicts'), () => null);
}

before(async () => {
  repo = await makeRepo({ files: { 'a.css': 'one\ntwo\nthree\n', 'b.css': 'red\ngreen\nblue\n', 'c.txt': 'clean\n' } });
  await repo.git('checkout', '-b', 'feature');
  fs.writeFileSync(path.join(repo.path, 'a.css'), 'one\ntwo (feature)\nthree\n');
  fs.writeFileSync(path.join(repo.path, 'b.css'), 'red\ngreen (feature)\nblue\n');
  fs.writeFileSync(path.join(repo.path, 'c.txt'), 'clean\nfrom feature\n');
  await repo.git('commit', '-qam', 'feature');
  await repo.git('checkout', '-q', 'main');
  fs.writeFileSync(path.join(repo.path, 'a.css'), 'one\ntwo (main)\nthree\n');
  fs.writeFileSync(path.join(repo.path, 'b.css'), 'red\ngreen (main)\nblue\n');
  await repo.git('commit', '-qam', 'main');
  await mergeFeature();
  app = await startApp({ folder: repo.path });
});

after(async () => {
  await app?.stop({ failed });
  await repo?.dispose();
});

step('the Git window shows the merge under way, its conflicts first and what merged cleanly staged', async () => {
  await openGit(app);
  await app.waitFor('.gw-merge-bar:not([hidden])', { text: 'Merging feature into main' });
  await app.waitFor('.gw-merge-bar', { text: '2 conflicts left' });
  assert.deepEqual(await filesIn(app, 'Conflicts'), ['a.css', 'b.css']);
  assert.deepEqual(await filesIn(app, 'Staged'), ['c.txt']);
  assert.equal(await app.eval(t => t.$('[data-merge="commit"]').disabled), true, 'Commit the merge stays off while conflicts are left');
});

step('a conflicted file opens with both sides and the result, its conflict a hole to fill', async () => {
  await openFile(app, 'Conflicts', 'a.css');
  await app.waitFor('.mc-grid');
  assert.equal(await app.text('.mc-ours .mc-tag'), 'Yours');
  assert.equal(await app.text('.mc-theirs .mc-tag'), 'Incoming');
  assert.match(await app.text('.mc-ours .pv-row.mc-c'), /two \(main\)/);
  assert.match(await app.text('.mc-theirs .pv-row.mc-c'), /two \(feature\)/);
  assert.equal(await app.eval(t => t.$$('.mc-result .mc-hole').length), 1);
});

step('Keep these lines settles the conflict: the file is written and staged', async () => {
  await app.click('.mc-theirs [data-mc="keep"]');
  await until(() => read('a.css') === 'one\ntwo (feature)\nthree\n', 'a.css written with the incoming line');
  await until(async () => (await filesIn(app, 'Staged')).includes('a.css'), 'a.css under Staged');
  await app.waitFor('.gw-merge-bar', { text: '1 conflict left' });
  assert.equal(await app.eval(t => !!t.$('.mc-grid')), true, 'the settled file stays shown');
});

step('Alt+Down goes on to the next conflicted file; Take both keeps both lines', async () => {
  await app.key('.gw-right', 'ArrowDown', { altKey: true });
  await app.waitFor('.gw-diff-path', { text: 'b.css' });
  await app.waitFor('.mc-grid');
  await app.click('[data-merge="both"]');
  await until(() => read('b.css') === 'red\ngreen (main)\ngreen (feature)\nblue\n', 'b.css written with both lines');
  await app.waitFor('.gw-merge-bar', { text: 'no conflicts left' });
});

step('text typed in the result is what the file gets', async () => {
  await app.type('[data-mc-edit="0"]', 'green (both, by hand)');
  await until(() => read('b.css') === 'red\ngreen (both, by hand)\nblue\n', 'b.css written as typed');
});

step('Commit the merge makes a merge commit of both branches', async () => {
  await until(() => app.eval(t => t.$('[data-merge="commit"]')?.disabled === false), 'Commit the merge on');
  assert.match(await app.eval(t => t.$('.gw-commit-msg').value), /^Merge feature into main/);
  await app.click('[data-merge="commit"]');
  await until(async () => (await repo.git('rev-list', '--parents', '-n1', 'HEAD')).trim().split(' ').length === 3, 'a merge commit');
  await until(() => app.eval(t => t.$('.gw-merge-bar').hidden), 'the merge bar gone');
  assert.equal(read('b.css'), 'red\ngreen (both, by hand)\nblue\n');
});

step('Abort the merge puts the branch back as before it', async () => {
  await repo.git('checkout', '-q', '-b', 'other', 'HEAD~1');
  fs.writeFileSync(path.join(repo.path, 'a.css'), 'one\ntwo (other)\nthree\n');
  await repo.git('commit', '-qam', 'other');
  const before = (await repo.git('rev-parse', 'HEAD')).trim();
  await mergeFeature();
  await app.click('[data-gw="refresh"]');
  await app.waitFor('.gw-merge-bar:not([hidden])', { text: 'Merging feature into other' });
  await app.click('[data-merge="abort"]');
  await confirm(app);
  await until(async () => (await repo.git('rev-parse', 'HEAD')).trim() === before && read('a.css') === 'one\ntwo (other)\nthree\n', 'the branch put back');
  await until(() => app.eval(t => t.$('.gw-merge-bar').hidden), 'the merge bar gone');
});
