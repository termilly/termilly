// @ts-check
// Permission prompts of Claude Code, Codex and Copilot, end to end through Termilly's hook helper, each fed its agent's
// own payloads. A command's prompt shows "Allow all from now on"; pressed, the next command's prompt is answered allow
// by the hook itself (Claude Code, Copilot) with no card; Codex's has no hook answer and is answered on its screen
// (allow-everything.e2e.mjs). What asks the user rather than for a permission still waits while it allows everything:
// a question the agent asks with notify_user ("May I run it?"), and Claude Code's AskUserQuestion and plan. Copilot
// asks the hook even for Termilly's own MCP tools, which it may use without asking: no card for those.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: src/Termilly.Agent/Agents/CopilotAgent.cs src/Termilly.Agent/HookDecision.cs src/Termilly.App/AgentHooks.cs
// js/alloweverything.js js/allowallbutton.js js/inboxrows.js js/inboxpanel.js
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const ALLOW_ALL = 'Allow all from now on';
const NEEDS_INPUT = 'needs-input';
/** How long something is watched that must not happen (ms). */
const NOT_HAPPENING_MS = 1500;

/** A PermissionRequest as Claude Code and Codex send it. @param {string} session @param {string} tool @param {object} input */
const claudeFields = (session, tool, input) => ({ hook_event_name: 'PermissionRequest', session_id: session, tool_name: tool, tool_input: input });
/** A PermissionRequest as Copilot sends it, in its own words. @param {string} session @param {string} tool @param {object} input */
const copilotFields = (session, tool, input) => ({ hookName: 'permissionRequest', sessionId: session, permissionSuggestions: [], toolName: tool, toolInput: input });

/**
 * Each agent: its id on the helper's command line, its PermissionRequest's fields, its shell tool, what the hook prints
 * to allow (AgentDefinitions.cs; none for Codex), its own tools that never get a card, and what asks the user.
 */
const AGENTS = [
  { id: 'claude', fields: claudeFields, shell: 'Bash',
    allow: '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}',
    own: [], asks: [['AskUserQuestion', { questions: [{ question: 'Which port?', options: [{ label: '8080' }, { label: '3000' }] }] }],
      ['ExitPlanMode', { plan: 'Rename the helper.' }]] },
  { id: 'codex', fields: claudeFields, shell: 'Bash', allow: '', own: [], asks: [] },
  { id: 'copilot', fields: copilotFields, shell: 'powershell', allow: '{"behavior":"allow"}',
    own: [['termilly/notify_user', { title: 'May I run `echo one`?', ui: 'approve' }]], asks: [] },
];

for (const agent of AGENTS) {
  describe(`${agent.id}'s permission prompts`, () => {
    const session = randomUUID();
    const work = path.join(tmpdir(), `termilly-permissions-${agent.id}-${process.pid}`);
    /** The requests in the order the steps send them: its own tools, two commands, then what asks the user. */
    const requests = [...agent.own, [agent.shell, { command: 'echo one' }], [agent.shell, { command: 'echo two' }], ...agent.asks];
    const firstCommand = agent.own.length;
    let app;
    let failed = false;
    let sent = 0;

    /** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
    const step = (name, run) => test(name, async () => {
      try {
        await run();
      } catch (e) {
        failed = true;
        await app?.screenshot(`${agent.id}-${name.replace(/\W+/g, '-')}`).catch(() => null);
        throw e;
      }
    });

    /** A file of the run's folder. @param {string} name */
    const file = name => path.join(work, name);
    /** Whether a file is there. @param {string} name */
    const exists = name => access(file(name)).then(() => true, () => false);

    /**
     * The script the terminal runs: the agent's session starts, then each request goes to the helper once the test
     * says go, its reply kept. The terminal stays busy between them, as it would with the agent running.
     */
    async function writeScript() {
      await mkdir(work, { recursive: true });
      await writeFile(file('start.json'), JSON.stringify({ hook_event_name: 'SessionStart', session_id: session, source: 'startup', cwd: work }));
      await Promise.all(requests.map(([tool, input], i) => writeFile(file(`request${i}.json`), JSON.stringify({ ...agent.fields(session, tool, input), cwd: work }))));
      const lines = [`cd '${work}'`, `termilly-hook hook 1 SessionStart ${agent.id} < start.json`, 'touch started'];
      requests.forEach((_, i) => lines.push(`while [ ! -f go${i} ]; do sleep 0.1; done`,
        `termilly-hook hook 1 PermissionRequest ${agent.id} < request${i}.json > reply${i}.txt`, `touch done${i}`));
      lines.push('while [ ! -f end ]; do sleep 0.1; done');
      await writeFile(file('hooks.sh'), lines.join('\n') + '\n');
    }

    /** Sends the next request through the helper and returns what it printed for the agent. */
    async function request() {
      const i = sent++;
      await writeFile(file(`go${i}`), '');
      await until(() => exists(`done${i}`), `request ${i} answered`);
      return (await readFile(file(`reply${i}.txt`), 'utf8')).trim();
    }

    /** The terminal as the user sees it: its flag, its agent, and the Allow all button on its notification row. */
    const shown = () => app.eval(async t => {
      const { state } = await t.import('store.js');
      const tab = [...state.tabs.values()][0];
      return { on: tab.allowEverything === true, agent: tab.agent?.state ?? null, kind: tab.agent?.kind ?? null,
        tool: tab.agent?.tool ?? null, allowAll: t.$('.inbox-row[data-pane] .allow-all-btn')?.textContent.trim() ?? null };
    });

    /** What's shown after a moment: for checks that something didn't happen. */
    const shownAfterAMoment = async () => {
      await new Promise(resolve => setTimeout(resolve, NOT_HAPPENING_MS));
      return shown();
    };

    before(async () => {
      await rm(work, { recursive: true, force: true });
      await writeScript();
      app = await startApp({ name: `permission-hooks-${agent.id}` });
      await app.waitFor('.xterm');
      await until(() => app.eval(async t => !![...(await t.import('store.js')).state.tabs.values()][0]?.shellMarks), 'the first prompt');
      await app.eval(async (t, script) => {
        const { state } = await t.import('store.js');
        const { send } = await t.import('host.js');
        const { PAGE } = await t.import('protocol.js');
        send(PAGE.input, { id: [...state.tabs.values()][0].id, data: `sh '${script}'\r` });
      }, file('hooks.sh'));
      await until(() => exists('started'), 'the session started');
      await app.click('#inbox-button');
    });

    after(async () => {
      await writeFile(file('end'), '').catch(() => null);
      await app?.stop({ failed });
      await rm(work, { recursive: true, force: true });
    });

    if (agent.own.length) {
      step('a PermissionRequest for Termilly\'s own tool shows no card and gets no answer', async () => {
        for (let i = 0; i < agent.own.length; i++) assert.equal(await request(), '', 'the agent goes on, as it allows the tool anyway');
        const now = await shownAfterAMoment();
        assert.notEqual(now.agent, NEEDS_INPUT);
        assert.equal(now.allowAll, null, 'no Allow row');
      });
    }

    step('a command\'s PermissionRequest waits, with "Allow all from now on" on its row', async () => {
      assert.equal(sent, firstCommand);
      assert.equal(await request(), '', 'not allowed yet: the agent asks on its screen');
      const now = await until(async () => { const s = await shown(); return s.allowAll ? s : null; }, `"${ALLOW_ALL}" on the row`);
      assert.equal(now.agent, NEEDS_INPUT);
      assert.equal(now.kind, agent.id);
      assert.equal(now.allowAll, ALLOW_ALL);
      await app.screenshot(`${agent.id}-allow-all-row`);
    });

    step('"Allow all from now on" turns it on, and the next command\'s prompt is allowed with no card', async () => {
      await app.click('.inbox-row[data-pane] .allow-all-btn');
      await until(async () => (await shown()).on, 'allows everything');
      assert.equal(await request(), agent.allow, agent.allow ? 'the hook allows it' : 'no hook answer: the prompt on its screen is answered');
      const now = await shownAfterAMoment();
      assert.equal(now.on, true);
      assert.equal(now.allowAll, null, 'no row asks');
    });

    for (const [tool] of agent.asks) {
      step(`${tool} still waits for the user while it allows everything`, async () => {
        assert.equal(await request(), '', 'the hook doesn\'t answer for the user');
        const now = await until(async () => { const s = await shown(); return s.tool === tool ? s : null; }, `${tool} shown`);
        assert.equal(now.agent, NEEDS_INPUT);
        assert.equal((await shownAfterAMoment()).agent, NEEDS_INPUT, 'nothing answered it');
      });
    }

    step('a question asking to run a command still waits for the user while it allows everything', async () => {
      await app.eval(async t => {
        const { state } = await t.import('store.js');
        const { callApi } = await t.import('api.js');
        const from = [...state.tabs.values()][0].id;
        Promise.resolve(callApi('notify', { id: 'run', ui: 'approve', title: 'May I run `whoami`?', from }))
          .then(answer => { globalThis.__answer = answer; });
      });
      const card = '.inbox-feed .q-card[data-question="q:run"]';
      await app.waitFor(`${card}.waiting`);
      await new Promise(resolve => setTimeout(resolve, NOT_HAPPENING_MS));
      assert.equal(await app.eval(() => globalThis.__answer ?? null), null, 'not answered for the user');
      await app.click(`${card} [data-q="approve"]`);
      assert.deepEqual(await until(() => app.eval(() => globalThis.__answer ?? null), 'the answer'), { approved: true });
    });
  });
}
