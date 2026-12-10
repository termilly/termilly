// The agent view of an SSH terminal: Claude Code runs on the server, its transcript there is followed over ssh with the
// terminal's own settings, and the view's @ picker lists the server's files. A fake ssh stands in for the server (this
// machine), logging each command it was given. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: src/Termilly.App/Features/CompactRemote.cs src/Termilly.App/Services/RunningPrograms.cs src/Termilly.App/Features/CompactFeed.cs src/Termilly.App/Features/CompactFiles.cs src/Termilly.App/LineSplitter.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, writeFile, appendFile, readFile, rm, chmod } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { startApp } from './harness.mjs';
import { until, clickText, skipTour } from './gitsteps.mjs';
import { viewSwitch } from './viewswitch.mjs';

const SESSION = '0b5c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3';

/** ssh for the test: options and the host are passed over; a command runs in sh here, none starts a shell. */
const FAKE_SSH = `#!/bin/sh
while [ $# -gt 0 ]; do case "$1" in -o|-p|-J|-i|-l|-F) shift 2;; -*) shift;; *) break;; esac; done
shift
printf '%s\\n' "$*" >> "$E2E_SSH_LOG"
if [ $# -gt 0 ]; then exec sh -c "$*"; else exec bash --norc -i; fi
`;

const user = (uuid, text) => `${JSON.stringify({ type: 'user', uuid, cwd: '/srv/app', message: { role: 'user', content: text } })}\n`;
const reply = (uuid, text) => `${JSON.stringify({ type: 'assistant', uuid, cwd: '/srv/app', message: { role: 'assistant', content: [{ type: 'text', text }] } })}\n`;

let app, bin, log, transcript, failed = true;

/** What the fake ssh was asked to run, one command a line. */
const asked = async () => { try { return (await readFile(log, 'utf8')).split('\n').filter(Boolean); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };

/** The server's processes following the session's transcript. */
const following = () => {
  try { return execFileSync('pgrep', ['-f', `tail -c \\+[0-9]+ -F .*${SESSION}`], { encoding: 'utf8' }).trim().split('\n').filter(Boolean); }
  catch { return []; } // pgrep finds none
};

before(async () => {
  bin = await mkdtemp(path.join(os.tmpdir(), 'termilly-ssh-'));
  log = path.join(bin, 'ssh.log');
  await writeFile(path.join(bin, 'ssh'), FAKE_SSH);
  await chmod(path.join(bin, 'ssh'), 0o755);
  app = await startApp({ name: 'ssh-agent-view', env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, E2E_SSH_LOG: log } });
  await app.waitFor('.xterm');
  await skipTour(app);
});

after(async () => { await app?.stop({ failed }); await rm(bin, { recursive: true, force: true }); });

test('an SSH terminal running Claude shows its session from the server, and @ lists the server\'s files', async () => {
  // The app's HOME stands for the server's: Claude Code's transcripts and the project's files are there.
  const home = path.join(app.dataDir, 'home');
  // A host, and a terminal on it.
  await app.eval(async t => {
    const { updateSettings } = await t.import('preferences.js');
    const { GROUPS } = await t.import('store.js');
    const { IDENTITY } = await t.import('ssh.js');
    updateSettings(GROUPS.ssh, { connections: [{ id: 'e2e', name: 'e2e-host', host: '127.0.0.1', user: null, port: 2222, jump: null, identity: IDENTITY.agent, keyPath: null, secretRef: null, tags: [] }] });
  });
  const profile = await until(() => app.eval(async t => (await t.import('store.js')).state.profiles.find(p => p.source === 'ssh')?.id ?? null), 'the host\'s profile');
  const id = await app.eval(async (t, profile) => {
    const { newTab } = await t.import('panes.js');
    return newTab({ profile }).id;
  }, profile);
  await until(async () => (await asked()).length > 0 || app.eval((t, id) => !!t.$(`.pane[data-tab="${id}"] .xterm`), id), 'the terminal on the host');

  // Claude Code starts there: its hook reports the session through the terminal, as termilly-hook.sh does.
  transcript = path.join(home, '.claude', 'projects', '-srv-app', `${SESSION}.jsonl`);
  await mkdir(path.dirname(transcript), { recursive: true });
  await writeFile(transcript, user('u1', 'Fix the build on the server'));
  await app.eval(async (t, id, report) => {
    const { state } = await t.import('store.js');
    const tab = state.tabs.get(id);
    await new Promise(r => tab.view.term.write(`\x1b]1337;TermillyHook=1;SessionStart;${report}\x07`, r));
  }, id, Buffer.from(JSON.stringify({ event: 'SessionStart', session: SESSION })).toString('base64'));
  await until(() => app.eval(async (t, id) => {
    const { state, runningAgent } = await t.import('store.js');
    return runningAgent(state.tabs.get(id)) === 'claude' && state.tabs.get(id).agent?.session;
  }, id), 'the terminal runs Claude, in that session');

  // The view comes on: the session's lines come from the server, through ssh.
  await app.click(viewSwitch(`.pane[data-tab="${id}"]`));
  await clickText(app, '.menu-row', 'Compact');
  await until(() => app.eval(t => t.$$('.cv-prompt').some(p => p.textContent.includes('Fix the build on the server'))), 'the prompt from the server');
  const follow = (await asked()).find(c => c.includes(`${SESSION}.jsonl`));
  assert.ok(follow?.includes('tail -c +1 -F'), `the transcript followed over ssh (${await asked()})`);

  // What Claude writes there next shows as it comes.
  await appendFile(transcript, reply('a1', 'Fixed: the server build passes'));
  await until(() => app.eval(t => t.$$('.cv-reply').some(p => p.textContent.includes('Fixed: the server build passes'))), 'the reply from the server');
  assert.ok(following().length > 0, 'the server follows the transcript while the view is on');

  // @ lists the server's files, found there.
  const folder = path.join(home, 'srv-app');
  await mkdir(path.join(folder, 'src'), { recursive: true });
  await mkdir(path.join(folder, 'node_modules', 'x'), { recursive: true });
  await writeFile(path.join(folder, 'src', 'server.js'), '');
  await writeFile(path.join(folder, 'node_modules', 'x', 'server.js'), '');
  const found = await app.eval(async (t, id, dir) => {
    const { request } = await t.import('host.js');
    const { PAGE } = await t.import('protocol.js');
    return (await request(PAGE.compactFiles, { id, dir, text: 'server' })).paths;
  }, id, folder);
  assert.deepEqual(found, ['src/server.js']);
  assert.ok((await asked()).some(c => c.includes('find .') && c.includes('-print0')), 'the files found over ssh');

  // The view goes off: the connection ends, and nothing is left following on the server.
  await app.click(viewSwitch(`.pane[data-tab="${id}"]`));
  await clickText(app, '.menu-row', 'Native');
  await until(() => following().length === 0, 'nothing left following the transcript on the server');
  failed = false;
});
