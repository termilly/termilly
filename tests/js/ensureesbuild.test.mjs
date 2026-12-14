// Installing esbuild for the build when it's missing (scripts/ensure-esbuild.mjs, scripts/BundlePage.targets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureEsbuild, dirLock, isInstalled, Outcome } from '../../scripts/ensure-esbuild.mjs';

/** A lock that records its use, so a test sees install run only while it's held. */
function fakeLock() {
  const lock = { held: false, taken: 0, acquire() { lock.held = true; lock.taken++; }, release() { lock.held = false; } };
  return lock;
}

test('esbuild already there: nothing is installed and no lock is taken', () => {
  const lock = fakeLock();
  let installs = 0;
  const outcome = ensureEsbuild({ isReady: () => true, install: () => { installs++; return true; }, lock });
  assert.equal(outcome, Outcome.ready);
  assert.equal(installs, 0);
  assert.equal(lock.taken, 0);
});

test('esbuild missing: installed once, under the lock, and the lock let go', () => {
  const lock = fakeLock();
  let ready = false;
  let heldDuringInstall = false;
  const outcome = ensureEsbuild({
    isReady: () => ready,
    install: () => { heldDuringInstall = lock.held; ready = true; return true; },
    lock,
  });
  assert.equal(outcome, Outcome.installed);
  assert.ok(heldDuringInstall);
  assert.equal(lock.held, false);
});

test('another build installed it while this one waited for the lock: not installed again', () => {
  const lock = fakeLock();
  const answers = [false, true];
  let installs = 0;
  const outcome = ensureEsbuild({ isReady: () => answers.shift(), install: () => { installs++; return true; }, lock });
  assert.equal(outcome, Outcome.ready);
  assert.equal(installs, 0);
  assert.equal(lock.held, false);
});

test('the install fails (offline, no npm): failed, and the lock let go', () => {
  const lock = fakeLock();
  const outcome = ensureEsbuild({ isReady: () => false, install: () => false, lock });
  assert.equal(outcome, Outcome.failed);
  assert.equal(lock.held, false);
});

test('the install throws: the lock is still let go', () => {
  const lock = fakeLock();
  assert.throws(() => ensureEsbuild({ isReady: () => false, install: () => { throw new Error('boom'); }, lock }));
  assert.equal(lock.held, false);
});

test('dirLock: a second taker waits until the first lets go', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-esbuild-'));
  const lockPath = path.join(dir, 'lock');
  try {
    const first = dirLock(lockPath, { staleMs: 60_000, waitMs: 5 });
    first.acquire();
    let waits = 0;
    const second = dirLock(lockPath, { staleMs: 60_000, waitMs: 5, sleep: () => { if (++waits === 3) first.release(); } });
    second.acquire();
    assert.equal(waits, 3);
    second.release();
    assert.equal(fs.existsSync(lockPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dirLock: a holder whose lock was taken over leaves the new holder\'s lock alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-esbuild-'));
  const lockPath = path.join(dir, 'lock');
  try {
    const slow = dirLock(lockPath, { staleMs: 60_000, waitMs: 5 });
    slow.acquire();
    const old = new Date(Date.now() - 120_000);
    fs.utimesSync(lockPath, old, old);
    const next = dirLock(lockPath, { staleMs: 60_000, waitMs: 5, sleep: () => {} });
    next.acquire();
    slow.release();
    assert.ok(fs.existsSync(lockPath));
    next.release();
    assert.equal(fs.existsSync(lockPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('isInstalled: esbuild alone isn\'t enough, npm must have finished (its node_modules/.package-lock.json)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-esbuild-'));
  try {
    fs.mkdirSync(path.join(root, 'node_modules', 'esbuild'), { recursive: true });
    fs.writeFileSync(path.join(root, 'node_modules', 'esbuild', 'package.json'), '{}');
    assert.equal(isInstalled(root), false);
    fs.writeFileSync(path.join(root, 'node_modules', '.package-lock.json'), '{}');
    assert.equal(isInstalled(root), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('dirLock: a lock left by a build that died is taken over once stale', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-esbuild-'));
  const lockPath = path.join(dir, 'lock');
  try {
    fs.mkdirSync(lockPath);
    const old = new Date(Date.now() - 120_000);
    fs.utimesSync(lockPath, old, old);
    let waits = 0;
    const lock = dirLock(lockPath, { staleMs: 60_000, waitMs: 5, sleep: () => { waits++; } });
    lock.acquire();
    assert.equal(waits, 0);
    lock.release();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
