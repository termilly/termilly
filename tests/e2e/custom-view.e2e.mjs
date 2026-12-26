// @ts-check
// Settings, Appearance, Agents: the Custom view's designer. The views are Minimal, Full, Custom and Native; Custom shows
// the kinds of line ticked, for all agents or for an agent set apart, and the preview and an agent's terminal follow
// the ticks.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/settings/customviewpick.js js/settings/appearanceagents.js js/customview.js js/compactshown.js js/agentview.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const DESIGNER = '.vd';
const PREVIEW = `${DESIGNER} .vd-preview`;
/** A tick's box, by the kind of line it shows. @param {string} pick */
const tick = pick => `${DESIGNER} .vd-item:has([data-vd-pick="${pick}"]) .check`;
const tab = kind => `${DESIGNER} [data-vd-tab="${kind}"]`;
const FOLLOW = `${DESIGNER} [data-vd-follow]`;

const custom = app => app.eval(async t => (await t.import('store.js')).state.settings.agents.customView);
/** How many of a selector's elements there are. */
const count = (app, selector) => app.eval((t, sel) => t.$$(sel).length, selector);

test('the Custom view shows the lines ticked in Settings, for all agents or one set apart', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'custom-view' });
    await app.waitFor('.pane .xterm');
    await app.eval(async t => (await t.import('settings.js')).openSettings('appearance-agents'));
    await app.waitFor(`${PREVIEW} .cv-prompt`);

    // The views there are, and a tab for all agents and each agent found.
    assert.deepEqual(await app.eval(t => t.$$('.seg[data-setting="agents.openIn"] button').map(b => b.textContent.trim())), ['Minimal', 'Full', 'Custom', 'Native']);
    const installed = await app.eval(async t => {
      const { AGENTS } = await t.import('agentkinds.js');
      return (await t.import('store.js')).installedAgents().filter(kind => AGENTS[kind].compact).map(kind => AGENTS[kind].name);
    });
    assert.deepEqual(await app.eval((t, sel) => t.$$(`${sel} [data-vd-tab]`).map(b => b.textContent.trim()), DESIGNER), ['All agents', ...installed]);
    assert.ok(await count(app, `${PREVIEW} .cv-step`) > 0, 'as it starts, the preview has the steps');
    assert.equal(await count(app, `${PREVIEW} .cv-thinking`), 2);

    // A tick off: saved for all agents, and the preview drops that kind of line.
    await app.click(tick('thinking'));
    await until(async () => (await custom(app)).all.thinking === false, 'Thinking off saved');
    await until(async () => (await count(app, `${PREVIEW} .cv-thinking`)) === 0, 'the preview has no thinking');

    // An agent's tab follows All agents until its switch is turned off; then its picks are its own.
    await app.click(tab('codex'));
    await app.waitFor(`${DESIGNER} .vd-same:not([hidden])`);
    assert.equal(await app.eval((t, sel) => t.$(sel).getAttribute('aria-checked'), FOLLOW), 'true');
    assert.equal(await count(app, `${DESIGNER} .vd-split.follows`), 1, 'its ticks are those of All agents, not to be changed');
    assert.equal(await count(app, `${DESIGNER} :is([data-vd-pick], [data-vd-under], [data-vd-from]):not(:disabled)`), 0, 'not by the keyboard either');
    await app.click(FOLLOW);
    await until(async () => (await custom(app)).agents?.codex?.thinking === false, 'Codex set apart, starting from All agents');
    assert.equal(await count(app, `${tab('codex')}.own`), 1, 'its tab is marked');
    await app.click(`${DESIGNER} [data-vd-under="all"]`);
    await app.click(tick('read'));
    await until(async () => { const c = await custom(app); return c.agents.codex.under === 'all' && c.agents.codex.read === false; }, 'Codex keeps its own picks');
    assert.deepEqual(await app.eval(async t => { const { all } = (await t.import('store.js')).state.settings.agents.customView; return [all.under, all.read]; }), ['failed', true], 'All agents is as it was');

    // Start from fills the ticks in: Minimal has no steps.
    await app.click(`${DESIGNER} [data-vd-from="minimal"]`);
    await until(async () => (await count(app, `${PREVIEW} .cv-step`)) === 0, 'the preview has no steps');
    assert.equal(await count(app, `${PREVIEW} .cv-reply`), 1, 'only the final answer is said');

    // Back with the others: its own picks are gone.
    await app.click(FOLLOW);
    await until(async () => !(await custom(app)).agents?.codex, 'Codex follows All agents again');
    await app.click(tab('all'));
    await app.screenshot('custom-view-designer');

    // An agent's terminal in Custom shows what is ticked, and follows a tick changed while it shows.
    await app.eval(async t => {
      (await t.import('settings/page.js')).closeSettings();
      const { state } = await t.import('store.js');
      const { openViewMenu } = await t.import('compact.js');
      const shown = [...state.tabs.values()].find(x => x.view?.term);
      const lines = [{ key: 'p', kind: 'prompt', text: 'hello' }, { key: 't', kind: 'thinking', text: 'thinking it over' },
        { key: '1', kind: 'tool', verb: 'Read', text: 'a.txt', detail: '3 lines', done: true, failed: false },
        { key: 'r', kind: 'reply', text: 'Done.', final: true }, { key: 'e', kind: 'end', text: '', detail: '5s' }];
      shown.compact = { lines, session: null, el: null, frame: 0, frameWin: null, sending: Promise.resolve(), writes: null };
      shown.agent = { source: 'hooks', kind: 'claude', state: 'idle' };
      // On Native the amounts are greyed: Termilly first, then Custom.
      const pick = async label => {
        openViewMenu(shown, shown.view.header.querySelector('.menu-btn'));
        await t.waitFor('.menu-row');
        [...t.$$('.menu-row')].find(r => r.textContent.trim() === label).click();
      };
      await pick('Chat');
      await pick('Custom');
      await t.waitFor('.pane .cv-prompt');
    });
    assert.deepEqual([await count(app, '.pane .cv-step'), await count(app, '.pane .cv-thinking')], [1, 0], 'steps show, thinking is off');
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { withPick, ALL_AGENTS, PICK } = await t.import('customview.js');
      (await t.import('preferences.js')).updateSettings('agents', { customView: withPick(state.settings.agents.customView, ALL_AGENTS, PICK.thinking, true) });
    });
    await until(async () => (await count(app, '.pane .cv-thinking')) === 1, 'thinking shows once it is ticked');

    // The ten template palettes are local to Chat. Switching to the theme keeps the layout and feed.
    await app.eval(async t => (await t.import('settings.js')).openSettings('appearance-agents'));
    await app.waitFor(`${PREVIEW} .cv-prompt`);
    const templates = await app.eval(t => t.$$('.seg[data-setting="agents.viewStyle"] button:has(g[data-palette])').map(b => b.dataset.value));
    assert.equal(templates.length, 10);
    const colors = new Set();
    for (const style of templates) {
      await app.click(`[data-setting="agents.viewStyle"] [data-value="${style}"]`);
      await app.waitFor(`.pane.compact-on[data-palette="${style}"] .compact-view[data-style="${style}"] .cv-reply`);
      await app.waitFor(`${PREVIEW} [data-palette="${style}"] .cv-prompt`);
      const [chat, preview] = await app.eval(t => ['.pane.compact-on', '.vd-preview'].map(s => {
        const view = t.$(s + ' .compact-view');
        return view.ownerDocument.defaultView.getComputedStyle(view).backgroundColor;
      }));
      assert.equal(chat, preview);
      colors.add(chat);
    }
    assert.equal(colors.size, templates.length);
    await app.click('[data-setting="agents.chatColors"] [data-value="theme"]');
    await app.waitFor('.pane.compact-on:not([data-palette]) [data-style="correspondence"] .cv-reply');
    await app.waitFor(`${PREVIEW} [data-style="correspondence"]:not([data-palette]) .cv-reply`);
    assert.equal(await app.eval(t => {
      const pane = t.$('.pane.compact-on');
      const win = pane.ownerDocument.defaultView;
      const surface = el => win.getComputedStyle(el).getPropertyValue('--surface');
      return surface(pane) === surface(pane.ownerDocument.documentElement);
    }), true);
    await app.click('[data-setting="agents.chatColors"] [data-value="original"]');
    await app.waitFor('.pane.compact-on[data-palette="correspondence"] .cv-reply');
    await app.click('[data-setting="agents.viewStyle"] [data-value="margin"]');
    await app.waitFor('.pane.compact-on:not([data-palette]) [data-style="margin"] .cv-reply');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
