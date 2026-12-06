// @ts-check
// Makes the end-to-end tests run by themselves after each merge (#97): git hooks start scripts/e2e-run.mjs in the
// background, which tests what changed on the test machine and writes its report. A plain commit starts nothing, and a
// run still waiting gives way to a newer one of its branch (scripts/e2e-queue.mjs).
//
// Run: node scripts/e2e-hook.mjs install | remove
// Reports go where E2E_REPORTS or `git config termilly.e2eReports` says (default tests/e2e/runs); the hooks' own output
// goes to tests/e2e/runs/hook.log.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOOK_MARK, HOOK_NAMES, HOOK_TEXT } from './e2e-queue.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** A hook's file in the repository's hooks folder (a worktree's is its main repository's). @param {string} name */
const hookFile = name => path.resolve(root, execFileSync('git', ['rev-parse', '--git-path', `hooks/${name}`], { cwd: root, encoding: 'utf8' }).trim());

const [action] = process.argv.slice(2);
const files = HOOK_NAMES.map(hookFile);
const ours = files.filter(file => existsSync(file) && readFileSync(file, 'utf8').includes(HOOK_MARK));
if (action === 'install') {
  const others = files.filter(file => existsSync(file) && !ours.includes(file));
  if (others.length) {
    console.error(`A hook of another kind is there (${others.join(', ')}): nothing installed.`);
    process.exitCode = 1;
  } else {
    for (const file of files) {
      writeFileSync(file, HOOK_TEXT);
      chmodSync(file, 0o755);
    }
    console.log(`Installed: each merge runs the tests it needs (${files.join(', ')}).`);
  }
} else if (action === 'remove') {
  for (const file of ours) rmSync(file);
  console.log(ours.length ? 'Removed.' : 'Nothing of ours to remove.');
} else {
  console.error('usage: node scripts/e2e-hook.mjs install | remove');
  process.exitCode = 2;
}
