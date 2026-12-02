// @ts-check
import { spawn } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';

/** Termilly's terminal variables (TERMILLY_PANE_ID, TERMILLY_PIPE, TERMILLY_TEAM...). */
const TERMILLY_VARIABLE = /^TERMILLY_/i;

/**
 * This process's environment without Termilly's terminal variables, and `extra`: tests run in a Termilly terminal
 * inherit them, and a fake agent started with them would speak to that Termilly as its terminal.
 * @param {Record<string, string | undefined>} [extra]
 */
export const testEnv = (extra = {}) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !TERMILLY_VARIABLE.test(name))),
  ...extra,
});

export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(stdout.trimEnd()) : reject(new Error(`${command} exited ${code}: ${stderr}`)));
  });
}

export async function until(check, { timeoutMs = 30_000, description = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let error;
  while (Date.now() < deadline) {
    try { if (await check()) return; } catch (e) { error = e; }
    await setTimeout(50);
  }
  throw new Error(`Timed out waiting for ${description}${error ? `: ${error.message}` : ''}`);
}

/** How long a stopped process's last output may take to arrive. */
const OUTPUT_SETTLE_MS = 500;

export async function terminate(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  // 'close' waits for its output pipes too, which a process it started in a session of its own (the background host)
  // keeps open: the exit, then a moment for the last output, is enough.
  const exited = new Promise(resolve => {
    child.once('close', resolve);
    child.once('exit', () => { setTimeout(OUTPUT_SETTLE_MS).then(resolve); });
  });
  const signal = value => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    try {
      if (process.platform === 'win32') child.kill(value);
      else process.kill(-child.pid, value);
    } catch (error) {
      // Gone; or, on macOS, a group whose processes have all ended but aren't reaped yet (it answers EPERM then).
      if (error.code !== 'ESRCH' && !(error.code === 'EPERM' && process.platform === 'darwin')) throw error;
    }
  };
  signal('SIGTERM');
  const controller = new AbortController();
  const timer = setTimeout(2000, null, { signal: controller.signal }).then(() => signal('SIGKILL')).catch(error => {
    if (error.name !== 'AbortError') throw error;
  });
  try { await Promise.race([exited, timer.then(() => exited)]); }
  finally { controller.abort(); }
}
