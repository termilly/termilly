// The status bar's model picker (js/modelpicker.js, js/effortslider.js): Claude Code's models under Anthropic by name
// only, the older ones folded until asked for, and the effort its status line says on a slider under them, also named on
// the status bar. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/modelpicker.js js/effortslider.js js/agentmodels.js js/statusbar.js js/claudeusage.js css/modelpicker.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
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

/** Waits until a check in the page holds. @param {(t: any) => unknown} check @param {string} what */
async function until(check, what) {
  for (let i = 0; i < 100; i++) {
    if (await app.eval(check)) return;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(`never: ${what}`);
}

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

step('the picker lists the newest models under Anthropic, names only, the older ones folded', async () => {
  await app.click('.sb-model');
  await app.waitFor('.context-menu.model-picker .menu-row');
  assert.deepEqual(await rows(), ['# Anthropic', 'Default', 'Fable 5.2', '✓ Opus 5.5', 'Sonnet 5.5', 'Haiku 5.5', 'Older models']);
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
  await until(t => !!t.$('.context-menu.model-picker') && Array.from(t.$$('.model-picker .menu-group')).length === 2, 'the older models');
  const all = await rows();
  assert.deepEqual(all.slice(6, 9), ['# Older models', 'Fable 5.1', 'Fable 5']);
  assert.ok(all.includes('Opus 4.8'));
  await app.screenshot('model-picker-older');
});

step('a click on the slider picks that level: the slider and the status bar show it at once', async () => {
  await app.eval(t => {
    const track = t.$('.model-picker .effort-track').getBoundingClientRect();
    t.$('.model-picker .effort-slider').dispatchEvent(new globalThis.MouseEvent('click', { bubbles: true, clientX: track.right, clientY: track.top + 8 }));
  });
  await until(t => t.$('.model-picker .effort-value')?.textContent === 'Max', 'Max on the slider');
  await until(t => t.$('.sb-model').textContent.includes('Max'), 'Max on the status bar');
  await app.screenshot('model-picker-max');
});

step('the arrow keys step the level, and stop at the ends', async () => {
  await app.eval(t => t.$('.model-picker .effort-slider').focus());
  await app.eval(t => t.$('.model-picker .effort-slider').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
  assert.equal(await app.eval(t => t.$('.model-picker .effort-value').textContent), 'Max');
  await app.eval(t => t.$('.model-picker .effort-slider').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  await until(t => t.$('.model-picker .effort-value')?.textContent === 'Extra high', 'Extra high after Left');
});
