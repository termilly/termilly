// Covers: js/compactsetup.js js/compact.js js/compactdrawer.js
// An agent's first run in the Chat view: the setup screens it shows before it reports open the terminal in the view, with
// the keyboard, and the prompt box comes back once it has reported.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startApp } from './harness.mjs';
import { makeRepo } from './repo.mjs';
import { until, skipTour } from './gitsteps.mjs';

const DRAWER = '.compact-view.drawer';
/** Well past the wait before a screen counts as setup (SETUP_AFTER_MS). */
const PAST_WAIT_MS = 2500;
const theme = [" Let's get started.", '', ' Choose the text style that looks best with your terminal', '', ' ❯ ✔ Auto (match terminal)', '     Dark mode', '     Light mode', '', ' enter to continue'];
const apiKey = ["  Welcome to Codex, OpenAI's command-line coding agent", '', '> Use your own OpenAI API key for usage-based billing', '', '  Paste or type your API key below.', '', '  Press enter to save'];
const RULE = '─'.repeat(40);
const ready = ['', '  Claude Code', '', RULE, '❯ ', RULE, '  ? for shortcuts'];

/** Starts the app with an agent drawing these lines, typed in a terminal in the Chat view. */
async function firstRun(name, agent, script, body) {
  const repo = await makeRepo();
  let app, failed = true;
  try {
    app = await startApp({ folder: repo.folder, name, openIn: 'minimal', agents: { [agent]: script } });
    await app.waitFor('.xterm');
    await skipTour(app);
    await app.eval(async (t, agent) => {
      const { state } = await t.import('store.js');
      const { typeAtPrompt } = await t.import('terminals.js');
      const tab = [...state.tabs.values()].find(tab => tab.view?.term);
      tab.view.term.focus();
      typeAtPrompt(tab, agent);
    }, agent);
    await app.waitFor('.compact-view');
    await body(app);
    failed = false;
  } finally { await app?.stop({ failed }); await repo.dispose(); }
}

const keys = async app => (await readFile(path.join(app.dataDir, 'keys.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));

test("Claude Code's theme picker shows in the Chat view and takes the keys; its report brings the prompt box back", () => firstRun('first-run-claude', 'claude', { stdout: '', prompt: { lines: theme, picks: [] } }, async app => {
  await app.waitFor(DRAWER);
  assert.equal(await app.eval(t => t.$('.compact-view .cv-open-terminal')), null, 'no note above it');
  assert.equal(await app.eval(() => !!globalThis.document.activeElement?.closest('.xterm')), true, 'the terminal has the keyboard');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView).view.term.input('\r', true);
  });
  await until(async () => (await keys(app)).some(e => e.event === 'key' && e.sequence === '\r'), 'Enter reached Claude');
  await app.eval(async t => {
    const { state, agentChanged } = await t.import('store.js');
    const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE } = await t.import('constants.js');
    const tab = [...state.tabs.values()].find(tab => tab.view?.term && tab.compactView);
    tab.agent = { state: AGENT_STATE.idle, source: AGENT_SOURCE.hooks, kind: AGENT_KIND.claude };
    agentChanged(tab);
  });
  await app.waitFor(DRAWER, { gone: true });
  await app.waitFor('.cv-input:not([readonly])');
}));

test('Claude Code at its own prompt before it reports never opens the terminal', () => firstRun('first-run-ready', 'claude', { stdout: '', prompt: { lines: ready, picks: [] } }, async app => {
  await new Promise(resolve => setTimeout(resolve, PAST_WAIT_MS));
  assert.equal(await app.eval((t, drawer) => !!t.$(drawer), DRAWER), false);
}));

test("Codex's API key, on its full screen, shows in the Chat view", () => firstRun('first-run-codex', 'codex', { stdout: '\x1b[?1049h', prompt: { lines: apiKey, picks: [] } }, async app => {
  await app.waitFor(DRAWER);
  assert.equal(await app.eval(t => t.$('.compact-view .cv-open-terminal')), null);
}));
