// Installs the repository's npm packages (`npm ci`) when esbuild, which bundles the page, is missing: a new clone or a
// new worktree has no node_modules, and a build without esbuild starts the page file by file (scripts/BundlePage.targets).
// Run by every build: `node scripts/ensure-esbuild.mjs`; exits 0 once esbuild is there, 1 when it couldn't be installed,
// and the build bundles the page only on 0.
//
// Termilly.Desktop and Termilly.Linux build side by side from one solution and both run this; a lock keeps them from
// running `npm ci` at once, which empties node_modules under the other.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** How a run ended. */
export const Outcome = Object.freeze({ ready: 'ready', installed: 'installed', failed: 'failed' });

/** `npm ci` takes seconds; a lock older than this was left by a build that died. */
const STALE_LOCK_MS = 15 * 60_000;
const LOCK_WAIT_MS = 250;
const INSTALL_COMMAND = 'npm ci --no-audit --no-fund';
const EXIT_FAILED = 1;
/** Who holds a lock: a file in its folder, so a holder whose lock was taken over doesn't remove the new one. */
const OWNER_FILE = 'owner';
/** What renaming onto a lock folder that's there says: EPERM on Windows, ENOTEMPTY or EEXIST elsewhere. */
const LOCK_TAKEN_CODES = ['EEXIST', 'ENOTEMPTY', 'EPERM'];

/**
 * Whether the packages are installed: esbuild there, and npm done. npm writes node_modules/.package-lock.json last,
 * so a build that looks while another one runs `npm ci` doesn't take a half-made node_modules for ready.
 * @param {string} root the repository
 */
export function isInstalled(root) {
  const modules = path.join(root, 'node_modules');
  return fs.existsSync(path.join(modules, 'esbuild', 'package.json')) && fs.existsSync(path.join(modules, '.package-lock.json'));
}

/**
 * Installs esbuild if it's missing, under the lock, checking again once the lock is held: a build that waited finds
 * what the other one installed.
 * @param {{ isReady: () => boolean, install: () => boolean, lock: { acquire: () => void, release: () => void } }} deps
 * @returns {string} an {@link Outcome}
 */
export function ensureEsbuild({ isReady, install, lock }) {
  if (isReady()) return Outcome.ready;
  lock.acquire();
  try {
    if (isReady()) return Outcome.ready;
    return install() && isReady() ? Outcome.installed : Outcome.failed;
  } finally {
    lock.release();
  }
}

/** Blocks the thread: the build waits on this script anyway, and there's nothing else to run meanwhile. */
function sleepFor(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)), 0, 0, ms);
}

/** The file's text, or undefined when it isn't there. */
function readIfThere(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return undefined;
    throw e;
  }
}

/**
 * A lock between processes: a folder, since making one either succeeds or finds it there, in one step.
 * @param {string} lockPath
 * @param {{ staleMs: number, waitMs: number, sleep?: (ms: number) => void }} options
 */
export function dirLock(lockPath, { staleMs, waitMs, sleep = sleepFor }) {
  const owner = path.join(lockPath, OWNER_FILE);
  const token = crypto.randomUUID();
  const isStale = () => {
    try {
      return Date.now() - fs.statSync(lockPath).mtimeMs > staleMs;
    } catch (e) {
      if (e.code === 'ENOENT') return false;
      throw e;
    }
  };
  // Moved aside first, then checked: two builds can both find the lock stale, and the second mustn't remove the lock
  // the first has just taken. A lock that turns out fresh goes back; if another was taken meanwhile, it's left aside.
  const clearStale = (seenOwner) => {
    const aside = `${lockPath}.${token}`;
    try {
      fs.renameSync(lockPath, aside);
    } catch (e) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    if (readIfThere(path.join(aside, OWNER_FILE)) === seenOwner) {
      fs.rmSync(aside, { recursive: true, force: true });
      return;
    }
    try {
      fs.renameSync(aside, lockPath);
    } catch (e) {
      // A third build took the lock in that moment: it holds it now, and the one moved aside stays in the temp folder.
      if (!LOCK_TAKEN_CODES.includes(e.code)) throw e;
    }
  };
  return {
    acquire() {
      for (;;) {
        try {
          fs.mkdirSync(lockPath);
          fs.writeFileSync(owner, token);
          return;
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
        }
        const seenOwner = readIfThere(owner);
        if (isStale()) clearStale(seenOwner);
        else sleep(waitMs);
      }
    },
    release() {
      if (readIfThere(owner) === token) fs.rmSync(lockPath, { recursive: true, force: true });
    },
  };
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  // In the temp folder, so it's never committed; named after the checkout, so worktrees don't wait on each other.
  const key = crypto.createHash('sha1').update(root.toLowerCase()).digest('hex');
  const lock = dirLock(path.join(os.tmpdir(), `termilly-npm-ci-${key}.lock`), { staleMs: STALE_LOCK_MS, waitMs: LOCK_WAIT_MS });
  const install = () => {
    console.log(`esbuild is missing: running ${INSTALL_COMMAND} in ${root}`);
    // A shell, so Windows finds npm.cmd.
    return spawnSync(INSTALL_COMMAND, { cwd: root, shell: true, stdio: 'inherit' }).status === 0;
  };
  if (ensureEsbuild({ isReady: () => isInstalled(root), install, lock }) === Outcome.failed) process.exitCode = EXIT_FAILED;
}

// Real paths: through a linked folder argv[1] and the module's own path differ, and skipping main() would exit 0 unchecked.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
