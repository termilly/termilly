// The status bar's model picker (js/modelpicker.js, js/effortslider.js): Claude Code's models by name only, the older
// ones folded until asked for, and the effort its status line says on a slider under them, also named on the status
// bar; Codex's models from its cache, with the effort of the one it runs. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/modelpicker.js js/effortslider.js js/agentmodels.js js/statusbar.js js/claudeusage.js js/codexmodels.js css/modelpicker.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { startApp } from './harness.mjs';

let app;
let failed = false;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** Waits until a check in the page holds. @param {(t: any, ...args: any[]) => unknown} check @param {string} what @param {any[]} args */
async function until(check, what, ...args) {
  for (let i = 0; i < 100; i++) {
    if (await app.eval(check, ...args)) return;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(`never: ${what}`);
}

/** Waits until the first terminal shows a text (what the picker typed there). @param {string} text */
const typed = text => until(async (t, text) => {
  const { state } = await t.import('store.js');
  const buffer = [...state.tabs.values()][0].view.term.buffer.active;
  return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true) ?? '').join('\n').includes(text);
}, `${text} typed`, text);

/** The picker's rows as they read: headings, then models with their tick. */
const rows = () => app.eval(t => Array.from(t.$('.context-menu.model-picker').children)
  .filter(r => r.matches('.menu-group, .menu-row'))
  .map(r => (r.matches('.menu-group') ? `# ${r.textContent.trim()}` : `${r.getAttribute('aria-checked') === 'true' ? '✓ ' : ''}${r.querySelector('.menu-label').textContent.trim()}`)));

before(async () => {
  app = await startApp({ name: 'model-picker' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS, state, agentChanged } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
    const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE } = await t.import('constants.js');
    // Claude Code between turns in the first terminal, on Opus 5.5 at high effort, as its status line says.
    const tab = [...state.tabs.values()][0];
    tab.agent = { state: AGENT_STATE.idle, source: AGENT_SOURCE.hooks, kind: AGENT_KIND.claude, session: 's1' };
    agentChanged(tab);
    t.fromHost('claude:context', { id: tab.id, session: 's1', used: 12, size: 200000, tokens: 24000, model: 'claude-opus-5-5' });
    t.fromHost('claude:effort', { id: tab.id, session: 's1', effort: 'high' });
  });
});

after(async () => { await app?.stop({ failed }); });

step('the status bar names the model and its effort', async () => {
  await until(t => t.$('.sb-model')?.textContent.includes('Opus 5.5'), 'the model on the status bar');
  assert.equal(await app.eval(t => t.$('.sb-model').textContent.replace(/\s+/g, ' ').trim()), 'Opus 5.5· High');
});

step('the picker lists the newest models with no heading over them, names only, the older ones folded', async () => {
  await app.click('.sb-model');
  await app.waitFor('.context-menu.model-picker .menu-row');
  assert.deepEqual(await rows(), ['Default', 'Fable 5.2', '✓ Opus 5.5', 'Sonnet 5.5', 'Haiku 5.5', 'Older models']);
  const look = await app.eval(t => {
    const menu = t.$('.context-menu.model-picker');
    return {
      width: Math.round(menu.getBoundingClientRect().width),
      hints: Array.from(menu.querySelectorAll('.menu-row .menu-hint')).map(h => h.textContent.trim()).filter(Boolean),
      effort: t.$('.model-picker .effort-value').textContent,
      labels: Array.from(t.$$('.model-picker .effort-label')).map(l => l.textContent),
      knobAtMiddle: Math.abs(t.$('.model-picker .effort-knob').getBoundingClientRect().left + 7 - (t.$('.model-picker .effort-track').getBoundingClientRect().left + t.$('.model-picker .effort-track').getBoundingClientRect().width / 2)) < 2,
    };
  });
  assert.deepEqual(look, { width: 220, hints: [], effort: 'High', labels: ['Low', 'High', 'Max'], knobAtMiddle: true });
  await new Promise(r => setTimeout(r, 300));
  await app.screenshot('model-picker');
});

step('Older models unfolds them under their own heading', async () => {
  await app.eval(t => Array.from(t.$$('.model-picker .menu-row')).find(r => r.textContent.includes('Older models')).click());
  await until(t => !!t.$('.context-menu.model-picker') && Array.from(t.$$('.model-picker .menu-group')).some(g => g.textContent.includes('Older models')), 'the older models');
  const all = await rows();
  assert.deepEqual(all.slice(5, 8), ['# Older models', 'Fable 5.1', 'Fable 5']);
  assert.ok(all.includes('Opus 4.8'));
  await app.screenshot('model-picker-older');
});

/** Fires a pointer event on the picker's slider, at a fraction of its rail. @param {string} type @param {number} at */
const pointer = (type, at) => app.eval((t, [type, at]) => {
  const track = t.$('.model-picker .effort-track').getBoundingClientRect();
  t.$('.model-picker .effort-slider').dispatchEvent(new globalThis.PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: track.left + track.width * at, clientY: track.top + 8 }));
}, [type, at]);

step('dragged, the slider names the level under the pointer; let go, it picks it and the status bar shows it', async () => {
  await pointer('pointerdown', 0.5);
  await pointer('pointermove', 1);
  assert.equal(await app.eval(t => t.$('.model-picker .effort-value').textContent), 'Max');
  assert.ok(await app.eval(t => !t.$('.sb-model').textContent.includes('Max')), 'not picked while the pointer is down');
  await pointer('pointerup', 1);
  await until(t => t.$('.sb-model').textContent.includes('Max'), 'Max on the status bar');
  await until(t => t.$('.model-picker .effort-value')?.textContent === 'Max', 'Max on the slider');
  await app.screenshot('model-picker-max');
});

step('the arrow keys step the level, and stop at the ends', async () => {
  await app.eval(t => t.$('.model-picker .effort-slider').focus());
  await app.eval(t => t.$('.model-picker .effort-slider').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  assert.equal(await app.eval(t => t.$('.model-picker .effort-value').textContent), 'Max');
  await app.eval(t => t.$('.model-picker .effort-slider').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  await until(t => t.$('.model-picker .effort-value')?.textContent === 'Extra high', 'Extra high after Left');
});

step('Codex: its models with no heading, and the effort of the one it runs on a slider that switches it with /model', async () => {
  const codex = path.join(app.dataDir, 'home', '.codex');
  await mkdir(codex, { recursive: true });
  const levels = efforts => efforts.map(effort => ({ effort, description: effort }));
  await writeFile(path.join(codex, 'models_cache.json'), JSON.stringify({ models: [
    { slug: 'gpt-6-luna', display_name: 'GPT-6-Luna', visibility: 'list', priority: 1, default_reasoning_level: 'medium', supported_reasoning_levels: levels(['low', 'medium', 'high']) },
    { slug: 'gpt-6-sol', display_name: 'GPT-6-Sol', visibility: 'list', priority: 2, default_reasoning_level: 'low', supported_reasoning_levels: levels(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']) },
  ] }));
  await writeFile(path.join(codex, 'config.toml'), 'model = "gpt-6-sol"\nmodel_reasoning_effort = "xhigh"\n');
  await app.eval(async t => {
    t.$('.context-menu')?.remove();
    const { state, agentChanged } = await t.import('store.js');
    const { AGENT_STATE, AGENT_KIND, AGENT_SOURCE } = await t.import('constants.js');
    const tab = [...state.tabs.values()][0];
    tab.agent = { state: AGENT_STATE.idle, source: AGENT_SOURCE.hooks, kind: AGENT_KIND.codex, session: 'c1' };
    delete tab.claude; // Claude Code's status line said its model and effort: Codex in its place hasn't replied yet
    agentChanged(tab);
    (await t.import('codexmodels.js')).refreshCodexModels();
  });
  await until(t => t.$('.sb-model')?.textContent.includes('GPT-6-Sol'), 'Codex\u2019s model on the status bar');
  assert.equal(await app.eval(t => t.$('.sb-model').textContent.replace(/\s+/g, ' ').trim()), 'GPT-6-Sol· Extra high');
  await app.click('.sb-model');
  await app.waitFor('.context-menu.model-picker .effort-slider');
  assert.deepEqual(await rows(), ['GPT-6-Luna', '✓ GPT-6-Sol']);
  assert.deepEqual(await app.eval(t => Array.from(t.$$('.model-picker .effort-label')).map(l => l.textContent)), ['Low', 'Extra high', 'Ultra']);
  await app.screenshot('model-picker-codex');
  await pointer('pointerdown', 0);
  await pointer('pointerup', 0);
  await until(t => t.$('.sb-model').textContent.includes('Low'), 'Low on the status bar');
  await typed('/model gpt-6-sol --reasoning=low');
  await app.eval(t => Array.from(t.$$('.model-picker .menu-row')).find(r => r.textContent.includes('GPT-6-Luna'))?.click());
  await until(t => t.$('.sb-model').textContent.replace(/\s+/g, ' ').includes('GPT-6-Luna· Low'), 'Luna at Low: the effort kept');
  await typed('/model gpt-6-luna --reasoning=low');
});
