// @ts-check
// Settings, Terminal, New terminals open: beside the terminal in use (as before), or as a tab with it. A split asked
// for by name (Split right, Split down) is a split either way.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/panes.js js/settings/terminal.js src/Termilly.App/Settings/SettingGroups.cs src/Termilly.App/Settings/SettingValues.cs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** The choice in Settings, and its buttons by value (C#'s SettingValues.NewTerminals). */
const CHOICE = '.seg[data-setting="terminal.newTerminals"]';
const AS_TAB = `${CHOICE} [data-value="tab"]`;
const BESIDE = 'split';
const TAB = 'tab';

/**
 * The shown workspace's layout as words: a terminal's name, [a|b] for terminals side by side, {a,b*} for a tab group
 * (the star marks the one shown), and the name of the terminal in use.
 */
const layout = app => app.eval(async t => {
  const { state } = await t.import('store.js');
  const ws = state.workspaces.find(w => w.id === state.activeId);
  const name = id => state.tabs.get(id)?.name;
  const words = node => (node.kind === 'leaf' ? name(node.tabId)
    : node.kind === 'split' ? `[${words(node.a)}|${words(node.b)}]`
      : `{${node.items.map(i => name(i.tabId) + (i.tabId === node.active ? '*' : '')).join(',')}}`);
  return { tree: words(ws.root), inUse: name(ws.focusId) };
});

const setting = app => app.eval(async t => (await t.import('store.js')).state.settings.terminal.newTerminals);

/** Opens a terminal the way the + button does, under a name. */
const open = (app, name) => app.eval(async (t, name) => void (await t.import('panes.js')).newTab({ name }), name);

test('new terminals open beside the one in use, or as a tab with it once the setting says so', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'new-terminals' });
    await app.waitFor('.pane .xterm');
    await app.eval(async t => { [...(await t.import('store.js')).state.tabs.values()][0].name = 'one'; });

    // As it always was: beside the terminal in use.
    assert.equal(await setting(app), BESIDE);
    await open(app, 'two');
    assert.deepEqual(await layout(app), { tree: '[one|two]', inUse: 'two' });

    // Picked in Settings: the next one is a tab with the terminal in use, shown and in use.
    await app.eval(async t => (await t.import('settings.js')).openSettings('terminal'));
    await app.waitFor(AS_TAB);
    await app.click(AS_TAB);
    await until(async () => (await setting(app)) === TAB, 'the setting saved');
    await open(app, 'three');
    assert.deepEqual(await layout(app), { tree: '[one|{two,three*}]', inUse: 'three' });

    // One more joins the same tabs, after the one in use.
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { focusTab } = await t.import('panes.js');
      focusTab([...state.tabs.values()].find(tab => tab.name === 'two'));
    });
    await open(app, 'four');
    assert.deepEqual(await layout(app), { tree: '[one|{two,four*,three}]', inUse: 'four' });

    // A split asked for is still a split: beside the whole tab group.
    await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { splitFocused } = await t.import('panes.js');
      splitFocused('column');
      [...state.tabs.values()].at(-1).name = 'five';
    });
    assert.deepEqual(await layout(app), { tree: '[one|[{two,four*,three}|five]]', inUse: 'five' });
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
