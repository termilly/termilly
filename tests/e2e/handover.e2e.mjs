// Covers: js/handover.js js/agentswitch.js js/agentexit.js js/compact.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startApp } from './harness.mjs';
import { until } from './process.mjs';

test('an empty chat switches agents in the same shell and keeps progress through the first prompt', async () => {
  const prompt = input => ({ prompt: { lines: ['─'.repeat(50)], input, picks: [], exitCommand: '/exit', timeoutMs: 120_000 } });
  const app = await startApp({ name: 'handover', openIn: 'minimal', env: { TERMILLY_HOST_PIPE: 'termilly-host-' + randomUUID() },
    agents: { claude: prompt('❯ '), codex: prompt('› ') } });
  let failed = true;
  try {
    await app.waitFor('.xterm');
    const { id, ids } = await app.eval(async t => {
      const { state } = await t.import('store.js');
      const tab = [...state.tabs.values()].find(tab => tab.view?.term);
      (await t.import('terminals.js')).typeAtPrompt(tab, 'claude');
      return { id: tab.id, ids: [...state.tabs.keys()] };
    });
    for (const [index, agent] of ['claude', 'codex', 'claude'].entries()) {
      const name = agent === 'claude' ? 'Claude' : 'Codex';
      await until(() => app.eval(async (t, { id, agent, name }) => {
        const { state, runningAgent, agentChanged } = await t.import('store.js');
        const tab = state.tabs.get(id);
        const h = (await t.import('handover.js')).handOverOf(tab);
        if (h?.problem) throw new Error(h.problem);
        const screen = tab.view.term.buffer.active;
        const input = screen.getLine(screen.cursorY + screen.baseY)?.translateToString(true).trim();
        if (runningAgent(tab) !== agent || input !== (agent === 'claude' ? '❯' : '›')) return false;
        // Claude reports on startup, before its first prompt. The fixture only draws its input line.
        if (agent === 'claude' && !tab.agent) {
          tab.agent = { kind: agent, source: 'hooks', state: 'idle', unused: true };
          agentChanged(tab);
        }
        return !h && tab.view.header.innerHTML.includes(name)
          && tab.view.body.querySelector('.cv-input')?.placeholder.includes(name);
      }, { id, agent, name }), { description: name + ' in the title bar and prompt box' });
      assert.deepEqual(await app.eval(async t => [...(await t.import('store.js')).state.tabs.keys()]), ids);
      if (index === 2) break;
      await app.eval(async (t, { id, agent }) => {
        const { state } = await t.import('store.js');
        (await t.import('handover.js')).handOver(state.tabs.get(id), { agent, model: '', effort: '' });
      }, { id, agent: agent === 'claude' ? 'codex' : 'claude' });
    }
    await app.eval(async (t, id) => {
      const tab = (await t.import('store.js')).state.tabs.get(id);
      const { handOver, handOverOf } = await t.import('handover.js');
      tab.view.body.querySelector('.cv-input').value = 'Read the files';
      handOver(tab, { agent: 'codex', model: '', effort: '' });
      const check = () => {
        const h = handOverOf(tab);
        if (!h || h.problem) return;
        if (tab.compact.drawer || tab.compact.el.hidden) tab.view.body.dataset.uncovered = h.step;
        globalThis.requestAnimationFrame(check);
      };
      check();
    }, id);
    await until(() => app.eval(async (t, id) => {
      const tab = (await t.import('store.js')).state.tabs.get(id);
      return tab.view.body.querySelector('.hb-balloon')?.textContent.includes('Codex is working');
    }, id), { description: 'working step in the balloon' });
    const result = await app.eval(async (t, id) => {
      const { state, agentChanged } = await t.import('store.js');
      const tab = state.tabs.get(id);
      const body = tab.view.body;
      const balloon = body.querySelector('.hb-balloon');
      const seen = { uncovered: body.dataset.uncovered ?? null, count: balloon.querySelector('.hb-count').textContent,
        cancel: !!balloon.querySelector('button'), duplicate: !!body.querySelector('.cv-working'), ids: [...state.tabs.keys()] };
      tab.agent = { kind: 'codex', source: 'hooks', state: 'done', hadTurn: true };
      agentChanged(tab);
      return seen;
    }, id);
    assert.deepEqual(result, { uncovered: null, count: '3 of 3', cancel: false, duplicate: false, ids });
    await until(() => app.eval(async (t, id) => !(await t.import('store.js')).state.tabs.get(id).view.body.querySelector('.hb-balloon'), id),
      { description: 'progress closes after the first turn' });
    failed = false;
  } finally { await app.stop({ failed }); }
});
