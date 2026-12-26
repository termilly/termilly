// @ts-check
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod, access, copyFile } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, until, terminate, testEnv } from './process.mjs';
import { lendLogin, takeLoginBack } from './login.mjs';
import { processesWith } from './procs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fakes = path.join(root, 'tests/e2e/fakes');
const out = path.join(root, 'tests/e2e/out');
/** A Mac's own terminal size (C#: TerminalSettings.MacDefaultFontSize). */
const MAC_FONT_SIZE = 14;

/**
 * The settings every test starts from: the ones the suite was written with, kept apart from what a new installation
 * starts with (C#: NewInstallDefaults, which has its own tests), so changing that doesn't change what the tests see.
 * The theme is left out, so each system keeps its own; a Mac keeps the system's font and its 14px terminals.
 */
async function suiteSettings() {
  const settings = JSON.parse(await readFile(path.join(root, 'tests/e2e/suite-settings.json'), 'utf8'));
  if (process.platform === 'darwin') { settings.interface.font = null; settings.terminal.fontSize = MAC_FONT_SIZE; }
  return JSON.stringify(settings);
}

/**
 * The view agents open in, for the terminals open already too: their own screen, which most tests read and type in, unless
 * a test asks for another. Runs in the app.
 * @param {any} t
 * @param {string} view
 */
async function openAgentsIn(t, view) {
  const { state, emit, EVENTS } = await t.import('store.js');
  const { savedView } = await t.import('agentview.js');
  (await t.import('preferences.js')).updateSettings('agents', { openIn: view });
  // The view's button on every title bar, which tests pick views with (viewswitch.mjs).
  state.paneBar = { ...state.paneBar, pins: { ...state.paneBar.pins, terminal: ['view'] } };
  emit(EVENTS.titlePins);
  for (const tab of state.tabs.values()) if (!tab.team && !tab.virtual) tab.compactView = savedView(view);
}

/**
 * Everything this test file started, and the data folders of its apps. They run detached (a process group of their
 * own), and the background host in a session of its own, so a test file ended early (a timeout, Ctrl+C, a cancelled
 * run) left its app, display and host running for days. They're ended with it now: on Linux every process that has
 * one of its apps' data folders in its environment (the app, its display, the host and its shells all inherit it); on
 * macOS the same, found with ps -E. An app's are ended when it stops, too.
 */
const started = new Set();
const dataDirs = new Set();
/** The shell test apps start with: bash, where every platform has it. */
const BASH = '/bin/bash';
/** How often, and how far apart, an ended app's data folder is tried again when its files are still held. */
const REMOVE_RETRIES = 20;
const REMOVE_RETRY_MS = 250;

/** @param {import('node:child_process').ChildProcess} child */
function track(child) {
  started.add(child);
  child.once('exit', () => started.delete(child));
  child.once('error', () => started.delete(child)); // never started: nothing to end
  return child;
}

/** Runs one end: a process that ended meanwhile is fine. @param {() => void} end */
function ending(end) {
  try { end(); } catch (error) { if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH') throw error; }
}


function endStarted() {
  for (const child of started) {
    if (!child.pid) continue;
    const pid = child.pid;
    if (process.platform === 'win32') ending(() => execFileSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore' }));
    else ending(() => process.kill(-pid, 'SIGKILL'));
  }
  endLeftBehind(dataDirs);
}

/** Ends what an app left running on its data (its background host, shells): Linux and macOS, where they can be found. @param {Set<string>} dirs */
function endLeftBehind(dirs) {
  for (const { pid } of processesWith([...dirs].map(dir => `TERMILLY_DATA_DIR=${dir}`))) ending(() => process.kill(pid, 'SIGKILL'));
}

process.once('exit', endStarted);
for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) {
  process.once(signal, () => {
    endStarted();
    // Whoever else listens (the test runner) ends the process its own way; with nobody else, the signal does as usual.
    if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
  });
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

function launch(command, args, env, logs) {
  const child = track(spawn(command, args, { cwd: root, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] }));
  child.stdout.on('data', data => logs.push(String(data)));
  child.stderr.on('data', data => logs.push(String(data)));
  child.on('error', error => logs.push(error.stack));
  return child;
}

async function displayFor(env, logs) {
  if (process.platform !== 'linux') return { display: env.E2E_DISPLAY ?? env.DISPLAY, child: null };
  if (env.E2E_DISPLAY) return { display: env.E2E_DISPLAY, child: null };
  const binary = env.E2E_XVFB ?? path.join(homedir(), 'e2e-tools/root/usr/bin/Xvfb');
  const libs = env.E2E_XVFB_LIBS ?? path.join(homedir(), 'e2e-tools/root/usr/lib/x86_64-linux-gnu');
  // Xvfb chooses and reserves the display itself, avoiding collisions between concurrent test files.
  const child = track(spawn(binary, ['-displayfd', '3', '-screen', '0', '1600x1000x24', '-nolisten', 'tcp'], {
    env: { ...env, LD_LIBRARY_PATH: [libs, env.LD_LIBRARY_PATH].filter(Boolean).join(path.delimiter) },
    detached: true, stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
  }));
  let number = '', error;
  child.stdio[3].on('data', data => { number += data; });
  child.stdout.on('data', data => logs.push(String(data)));
  child.stderr.on('data', data => logs.push(String(data)));
  child.on('error', value => { error = value; });
  try {
    await until(() => { if (error) throw error; return /^\d+\s*$/.test(number); }, { description: 'Xvfb display' });
    const display = `:${number.trim()}`;
    await until(async () => { await access(`/tmp/.X11-unix/X${number.trim()}`); return true; }, { description: 'Xvfb socket' });
    return { display, child };
  } catch (error) { await terminate(child); throw error; }
}

/**
 * Starts one isolated application. Call stop({ failed: true }) from failure cleanup to retain evidence. To start it
 * again on the same data (a restart), stop the first with { keepData: true } and pass its dataDir.
 */
export async function startApp({ folder, gh = {}, agents = {}, env = {}, name = 'test', dataDir: reused, realAgents = false, openIn = 'full' } = {}) {
  const dataDir = reused ?? await mkdtemp(path.join(tmpdir(), 'termilly-e2e-'));
  dataDirs.add(dataDir);
  const logs = [], xvfbLogs = [];
  const artifacts = path.join(out, `${name.replace(/[^a-zA-Z0-9_-]/g, '-')}-${path.basename(dataDir)}`);
  const scenario = path.join(dataDir, 'gh-scenario.json'), ghLog = path.join(dataDir, 'gh.jsonl');
  const agentScripts = path.join(dataDir, 'agents.json'), agentLog = path.join(dataDir, 'agents.jsonl');
  let appProcess, xvfb, display, stopped = false, evaluationFailed = false;
  const token = randomBytes(32).toString('hex'), port = await freePort();
  const gitConfig = path.join(dataDir, 'gitconfig');
  // A home of its own: the app's shells never read the real ~/.profile (which can put the real claude ahead of the
  // fakes on PATH) and Termilly's agent setup never touches the real ~/.claude or ~/.codex.
  const home = path.join(dataDir, 'home');
  // The same first shell on every machine (it's the login shell, $SHELL: zsh on macOS, bash on most Linux), so a test
  // sees the same thing everywhere. A test of another shell says so in its env.
  const appEnv = { ...testEnv(), SHELL: BASH, GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1', ...env,
    HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local', 'share'),
    XDG_CACHE_HOME: path.join(home, '.cache'), USERPROFILE: home,
    PATH: `${realAgents ? path.join(dataDir, 'fakes') : fakes}${path.delimiter}${env.PATH ?? process.env.PATH ?? ''}`,
    TERMILLY_DATA_DIR: dataDir, TERMILLY_TEST_DRIVER: String(port), TERMILLY_TEST_TOKEN: token,
    E2E_GH_SCENARIO: scenario, E2E_GH_LOG: ghLog, E2E_AGENTS: agentScripts, E2E_AGENT_LOG: agentLog,
    // What a fake agent drawing a prompt received from its terminal, key by key (compact.e2e.mjs reads it).
    E2E_AGENT_KEYS_LOG: path.join(dataDir, 'keys.jsonl') };
  const app = makeApp();
  try {
    await mkdir(home, { recursive: true });
    if (!reused) await writeFile(path.join(dataDir, 'settings.json'), await suiteSettings());
    if (realAgents) await giveRealAgents(dataDir, home, folder);
    await Promise.all([writeFile(gitConfig, ''), writeFile(scenario, JSON.stringify(gh)), writeFile(agentScripts, JSON.stringify(agents))]);
    if (process.platform !== 'win32') await Promise.all(['gh', 'claude', 'codex', 'docker', 'kubectl'].map(file => chmod(path.join(fakes, file), 0o755)));
    ({ display, child: xvfb } = await displayFor(appEnv, xvfbLogs));
    if (display) appEnv.DISPLAY = display;
    if (process.platform === 'linux') { appEnv.GDK_BACKEND = 'x11'; delete appEnv.WAYLAND_DISPLAY; }
    const binary = appEnv.E2E_APP ?? path.join(root, 'src/Termilly.Linux/bin/Debug/net10.0/termilly');
    appProcess = launch(binary, folder ? ['--open', path.resolve(folder)] : [], appEnv, logs);
    await until(async () => {
      if (appProcess.exitCode !== null) throw new Error(`App exited ${appProcess.exitCode}: ${logs.join('')}`);
      return (await request('/ready')).ok;
    }, { timeoutMs: 60_000, description: 'test driver ready' });
    // The recovery code is offered once, when the data folder is new.
    if (!reused) {
      await app.waitFor('.recovery [data-ok]');
      await app.click('.recovery [data-ok]');
      await app.waitFor('.recovery', { gone: true });
      await app.eval(openAgentsIn, openIn);
    }
    return app;
  } catch (error) { await app.stop({ failed: true }); throw error; }

  function request(route, body) {
    return fetch(`http://127.0.0.1:${port}${route}`, { method: body ? 'POST' : 'GET',
      headers: { 'X-Termilly-Test-Token': token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(35_000) });
  }

  function makeApp() {
    return {
      dataDir, artifacts,
      async eval(fn, ...args) {
        try {
          const response = await request('/eval', { code: `return await (${fn.toString()})(t, ...${JSON.stringify(args)});` });
          if (!response.ok) throw new Error(`Driver HTTP ${response.status}: ${await response.text()}`);
          const result = await response.json();
          if (result.error) throw new Error(typeof result.error === 'string' ? result.error : `${result.error.message}\n${result.error.stack ?? ''}`);
          return result.value;
        } catch (error) { evaluationFailed = true; throw error; }
      },
      click(selector, options = {}) { return this.eval((t, s, o) => { t.click(s, o); }, selector, options); },
      type(selector, text) { return this.eval((t, s, text) => { t.type(s, text); }, selector, text); },
      key(selector, key, options = {}) { return this.eval((t, s, k, o) => { t.key(s, k, o); }, selector, key, options); },
      text(selector) { return this.eval((t, s) => t.text(s), selector); },
      waitFor(selector, options = {}) { return this.eval(async (t, s, o) => { await t.waitFor(s, o); return true; }, selector, options); },
      /** Keys pressed for real, by their X names: a button is pressed by them, which key()'s events aren't. Linux only. */
      press(...keys) { return run('python3', [path.join(import.meta.dirname, 'xkeys.py'), ...keys], { env: { ...appEnv, DISPLAY: display } }); },
      /** A picture of the screen for the report: evidence only, so one that can't be taken is noted, not a failure. */
      async screenshot(name = 'screenshot') {
        const file = path.join(artifacts, `${name.replace(/[^a-zA-Z0-9_-]/g, '-')}.png`);
        try {
          await mkdir(artifacts, { recursive: true });
          if (process.platform === 'darwin') await run('screencapture', ['-x', file]);
          else await run('import', ['-window', 'root', file], { env: { ...appEnv, DISPLAY: display } });
          return file;
        } catch (error) {
          logs.push(`Screenshot ${name} not taken: ${error.message}\n`);
          return null;
        }
      },
      ghCalls() { return readCalls(ghLog); },
      agentCalls() { return readCalls(agentLog); },
      async stop({ failed = false, keepData = false } = {}) {
        if (stopped) return;
        stopped = true;
        failed ||= evaluationFailed;
        if (failed) {
          await mkdir(artifacts, { recursive: true });
          // macOS takes it without an X display.
          if (display || process.platform === 'darwin') await this.screenshot('failure');
        }
        await terminate(appProcess);
        // Its background host and shells too, unless it starts again on this data: left, they'd keep the test running.
        if (!keepData) endLeftBehind(new Set([dataDir]));
        await terminate(xvfb);
        if (realAgents) await takeLoginBack(home); // before its home can go: it may hold the only login that still works
        if (failed) await Promise.all([writeFile(path.join(artifacts, 'app.log'), logs.join('')),
          writeFile(path.join(artifacts, 'xvfb.log'), xvfbLogs.join('')), writeFile(path.join(artifacts, 'data-dir.txt'), dataDir)]);
        // Retried: on Windows the browser engine lets go of its files in the data folder a moment after the app ends.
        else if (!keepData) await rm(dataDir, { recursive: true, force: true, maxRetries: REMOVE_RETRIES, retryDelay: REMOVE_RETRY_MS });
      },
    };
  }
}

/** The fakes a test with real agents still gets: not the agents', the rest (GitHub, containers). */
const NOT_AGENTS = ['gh', 'gh.mjs', 'docker', 'kubectl'];

/**
 * A test with the real agents (#100): the real claude and codex on PATH (the other fakes stay), logged in with a copy of
 * this machine's login, and Claude Code's first start already done for the test's own home and folder. Its settings,
 * sessions and history stay the test's own.
 * @param {string} dataDir @param {string} home @param {string | undefined} folder
 */
async function giveRealAgents(dataDir, home, folder) {
  const own = path.join(dataDir, 'fakes');
  await mkdir(own, { recursive: true });
  await Promise.all(NOT_AGENTS.map(file => copyFile(path.join(fakes, file), path.join(own, file))));
  if (process.platform !== 'win32') await Promise.all(NOT_AGENTS.map(file => chmod(path.join(own, file), 0o755)));
  await mkdir(path.join(home, '.claude'), { recursive: true });
  await lendLogin(home);
  const trusted = Object.fromEntries([home, folder].filter(Boolean).map(f => [path.resolve(/** @type {string} */ (f)), { hasTrustDialogAccepted: true }]));
  await writeFile(path.join(home, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', projects: trusted }));
}

async function readCalls(file) {
  try { return (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line)); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
