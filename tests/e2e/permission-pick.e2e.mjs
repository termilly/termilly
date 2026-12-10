// A real Claude Code's permission prompt for a long command, answered from a Preview: the choice clicked there reaches
// the agent, as the notification center's Allow does: from the Compact card's Preview, and from the notification
// center's in the Native view. A Preview opened while Claude Code still draws its menu shows only some of its choices;
// one picked there still answers. (Auto mode's countdown, which ticks in the prompt while the Preview is open, is in
// tests/js/compactcard.test.mjs: it can't be made to show on purpose.) Runs only with
// E2E_REAL_AGENTS=1, on a machine where Claude Code is logged in (the harness copies the login into the test's home).
// Run with: E2E_REAL_AGENTS=1 node --test tests/e2e/permission-pick.e2e.mjs (on Linux, under Xvfb).
// Covers: js/compact.js js/compactpreview.js js/compactcard.js js/inboxpreview.js
import { test, before, after } from 'node:test';
import { existsSync, rmSync } from 'node:fs';
import { startApp } from './harness.mjs';
import { until } from './process.mjs';
import { viewSwitch } from './viewswitch.mjs';

const REAL = process.env.E2E_REAL_AGENTS === '1';
/** How long the real agent may take to start and to answer. */
const AGENT_MS = 120_000;
/** What a step's command writes: it exists once the agent was let run it. @param {string} step */
const made = step => `/tmp/termilly-pick-${process.pid}-${step}.txt`;
/** Each step's own file, and command: the agent won't run one it has run already. */
const STEPS = Object.freeze({ compact: 'compact', full: 'full' });
/** Lines enough that the prompt is taller than the terminal. */
const LINES = 70;
/** A command taller than the terminal, writing a step's file. @param {string} step */
const command = step => `printf '%s\\n' \\\n${Array.from({ length: LINES }, (_, i) => `  ${step}-${i} \\`).join('\n')}\n  > ${made(step)}`;
const clean = () => { for (const step of Object.values(STEPS)) rmSync(made(step), { force: true }); };
/** Claude Code's state while it waits on the user (C#: AgentStates). */
const NEEDS_INPUT = 'needs-input';

let app;
let failed = false;

before(async () => {
  if (!REAL) return;
  clean();
  app = await startApp({ name: 'permission-pick', realAgents: true });
  await app.waitFor('.xterm');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { typeAtPrompt } = await t.import('terminals.js');
    typeAtPrompt([...state.tabs.values()].find(tab => tab.view?.term), 'claude --model haiku --permission-mode default');
  });
  await until(() => agent(tab => !!tab.agent?.session), { timeoutMs: AGENT_MS, description: 'Claude Code started and reported its session' });
  // The first-run tour would stand over the notification center's button.
  await app.eval(t => t.$$('button').find(b => b.textContent?.trim() === 'Skip tour')?.click());
});

after(async () => {
  clean();
  await app?.stop({ failed });
});

/** @param {string} name @param {() => Promise<void>} body */
const step = (name, body) => test(name, { skip: !REAL && 'real agents run only with E2E_REAL_AGENTS=1' }, async () => {
  try { await body(); } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/**
 * Something about the terminal Claude Code runs in, worked out in the page.
 * @template T @param {(tab: any) => T} what a function the page runs on the tab (it can't see this file's names)
 */
const agent = what => app.eval(async (t, source) => {
  const { state, runningAgent } = await t.import('store.js');
  return new Function('tab', `return (${source})(tab)`)([...state.tabs.values()].find(tab => runningAgent(tab) === 'claude'));
}, what.toString());

/** Types a prompt into the agent and sends it. @param {string} text */
const ask = text => app.eval(async (t, text) => {
  const { state, runningAgent } = await t.import('store.js');
  const term = [...state.tabs.values()].find(tab => runningAgent(tab) === 'claude').view.term;
  term.paste(text);
  await new Promise(r => setTimeout(r, 500));
  term.input('\r', true);
}, text);

/** @param {string} label */
async function pickView(label) {
  await app.click(viewSwitch());
  await app.eval(async (t, label) => {
    const row = t.$$('.menu-row').find(r => r.textContent?.trim().startsWith(label));
    if (!row) throw new Error(`No ${label} in the view menu`);
    t.click(`.menu-row:nth-child(${[...row.parentElement.children].indexOf(row) + 1})`);
  }, label);
}

/**
 * Asks for the step's command, waits for the question, and picks Yes in the Preview the given button opens.
 * @param {string} step @param {() => Promise<string>} button
 */
async function yesFromPreview(step, button) {
  await ask(`Use the Bash tool exactly once to run this command exactly as written, as one call, then stop:\n${command(step)}`);
  await until(async () => (await agent(tab => tab.agent?.state)) === NEEDS_INPUT, { timeoutMs: AGENT_MS, description: 'the agent asks' });
  const selector = await button();
  await app.waitFor(selector);
  await app.click(selector);
  await app.waitFor('.cv-preview .ask-choices');
  await app.click('.cv-preview .cv-choice[data-choice="1"]');
  await app.waitFor('.cv-preview', { gone: true });
  await until(() => existsSync(made(step)), { timeoutMs: AGENT_MS, description: 'the command ran: Yes reached the agent' });
}

/** The agent's row's Preview in the notification center, opened. */
async function notificationCenterPreview() {
  await app.eval(async t => { const { emit, EVENTS } = await t.import('store.js'); emit(EVENTS.openInbox, {}); });
  return `.inbox-feed .inbox-row[data-pane="${await agent(tab => tab.id)}"] [data-preview]`;
}

step('a choice clicked in the Compact card\'s Preview reaches the agent', async () => {
  await pickView('Compact');
  await yesFromPreview(STEPS.compact, async () => '.cv-card .cv-preview-btn');
});

step('in the Native view, a choice clicked in the notification center\'s Preview reaches the agent', async () => {
  await pickView('Native');
  await yesFromPreview(STEPS.full, notificationCenterPreview);
});

