// When end-to-end runs start by themselves, and which waiting one gives way (scripts/e2e-queue.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { HOOK_NAMES, HOOK_TEXT, REPLACED_STATUS, queueScripts } from '../../scripts/e2e-queue.mjs';

/** How long a hook's background run is waited for, and how long none is taken as none, in ms. */
const RUN_WAIT_MS = 15_000;
const NO_RUN_MS = 1_500;
const pause = (/** @type {number} */ ms) => new Promise(resolve => setTimeout(resolve, ms));

/** A folder of the test's own, gone after it. @param {import('node:test').TestContext} t */
function folder(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'termilly-e2e-queue-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return dir;
}

/** A repository with the hooks, whose e2e-run.mjs only writes down how it was called. @param {import('node:test').TestContext} t */
function repository(t) {
  const dir = folder(t);
  const git = (/** @type {string[]} */ ...args) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  git('init', '-q', '-b', 'main');
  mkdirSync(path.join(dir, 'scripts'));
  writeFileSync(path.join(dir, 'scripts/e2e-run.mjs'), "import { appendFileSync } from 'node:fs';\nappendFileSync('called.txt', process.argv.slice(2).join(' ') + '\\n');\n");
  writeFileSync(path.join(dir, '.gitignore'), 'called.txt\ntests/\n');
  const commit = (/** @type {string} */ name, text = name) => {
    writeFileSync(path.join(dir, name), text);
    git('add', '.');
    git('commit', '-q', '-m', name);
  };
  commit('first');
  for (const name of HOOK_NAMES) {
    const file = path.join(dir, '.git/hooks', name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, HOOK_TEXT);
    chmodSync(file, 0o755);
  }
  const called = path.join(dir, 'called.txt');
  const calls = () => (existsSync(called) ? readFileSync(called, 'utf8').trim().split('\n') : []);
  const callsOnceRun = async () => {
    for (const end = Date.now() + RUN_WAIT_MS; !calls().length && Date.now() < end;) await pause(100);
    return calls();
  };
  return { git, commit, calls, callsOnceRun };
}

test('a commit starts no end-to-end run', async t => {
  const { commit, calls } = repository(t);
  commit('second');
  await pause(NO_RUN_MS);
  assert.deepEqual(calls(), []);
});

test('a merge starts one run, of its commit, that a newer one of the branch may replace', async t => {
  const { git, commit, callsOnceRun } = repository(t);
  git('checkout', '-q', '-b', 'team/one-1');
  commit('task');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--no-ff', '-m', 'Accept', 'team/one-1');
  assert.deepEqual(await callsOnceRun(), [`--head ${git('rev-parse', 'HEAD')} --branch main`]);
});

test('a squash starts none: nothing is committed yet', async t => {
  const { git, commit, calls, callsOnceRun } = repository(t);
  git('checkout', '-q', '-b', 'other');
  commit('one');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--no-ff', '-m', 'Accept', 'other');
  assert.equal((await callsOnceRun()).length, 1);
  git('checkout', '-q', 'other');
  commit('two');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--squash', 'other');
  await pause(NO_RUN_MS);
  assert.equal(calls().length, 1);
});

test('a merge finished by hand, after a conflict, starts one too', async t => {
  const { git, commit, callsOnceRun } = repository(t);
  git('checkout', '-q', '-b', 'other');
  commit('same', 'theirs');
  git('checkout', '-q', 'main');
  commit('same', 'ours');
  assert.throws(() => git('merge', '-q', 'other'));
  commit('same', 'both');
  assert.deepEqual(await callsOnceRun(), [`--head ${git('rev-parse', 'HEAD')} --branch main`]);
});

test('of the runs of a branch that wait, only the newest goes on; other branches and runs by hand are left alone', t => {
  const dir = folder(t).replaceAll('\\', '/');
  /** Runs a part of a run's script with git's own shell, as the test machine would. @param {string} script */
  const sh = script => {
    writeFileSync(path.join(dir, 'part.sh'), `${script}\n`);
    return spawnSync('git', ['-c', 'alias.part=!sh', 'part', `${dir}/part.sh`], { cwd: dir, encoding: 'utf8' }).status;
  };
  const queue = (/** @type {string | null} */ branch, /** @type {string} */ runId) => queueScripts({ branch, runId, folder: `'${dir}/newest'` });
  const older = queue('team/one', 'run-20261206T100000-a'), newer = queue('team/one', 'run-20261206T100500-b');
  const other = queue('main', 'run-20261206T100100-c'), byHand = queue(null, 'run-20261206T100200-d');
  // The newer one can be heard of first: the older still gives way.
  for (const run of [newer, older, other, byHand]) assert.equal(sh(run.enter), 0);
  assert.equal(sh(older.giveWay), REPLACED_STATUS);
  for (const run of [newer, other, byHand]) assert.equal(sh(run.giveWay), 0);
});
