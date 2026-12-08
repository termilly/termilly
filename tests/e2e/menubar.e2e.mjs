// The menu bar's commands (macOS), as the host hands them to the page: they do what their shortcuts do. And Cmd+, pressed
// in a terminal is the menu's alone: the page neither types it nor opens Settings.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/menubar.js js/menuselect.js js/keycommands.js js/main.js js/windows.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const SETTINGS = '#settings-layer .settings';
/** How long something that should do nothing gets to do something. */
const NOTHING_MS = 500;

let app;
let failed = false;

/** A test that marks the run failed when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** Picks a menu item, as the host says it. @param {string} id */
const pick = id => app.eval((t, id) => t.fromHost('menu:command', { id }), id);
/** The terminals' ids. @returns {Promise<string[]>} */
const terminals = () => app.eval(async t => [...(await t.import('store.js')).state.tabs.keys()]);
const settingsOpen = () => app.eval(t => !t.$('#settings-layer').hidden);

before(async () => {
  app = await startApp({ name: 'menubar' });
  await app.waitFor('.pane .xterm');
});

after(async () => { await app?.stop({ failed }); });

step('New Terminal opens one, and Close Terminal closes the one with the keys', async () => {
  const [first] = await terminals();
  await pick('newTerminal');
  await until(async () => (await terminals()).length === 2, 'a second terminal');
  await app.eval(async (t, id) => {
    const { state } = await t.import('store.js');
    const { focusTab } = await t.import('panes.js');
    focusTab(state.tabs.get(id));
  }, first);
  await pick('closeTerminal');
  await until(async () => (await terminals()).length === 1, 'one terminal left');
  assert.ok(!(await terminals()).includes(first), 'the one with the keys is closed');
});

step('Select All takes the terminal’s text as Select all does, and in a text field only its text', async () => {
  const selected = () => app.eval(async t => {
    const [tab] = (await t.import('store.js')).state.tabs.values();
    return tab.view.term.getSelection().length;
  });
  await app.eval(async t => {
    const [tab] = (await t.import('store.js')).state.tabs.values();
    (await t.import('panes.js')).focusTab(tab);
  });
  await pick('selectAllText');
  await until(async () => await selected() > 0, 'a selection in the terminal');
  const { to, cursor } = await app.eval(async t => {
    const [tab] = (await t.import('store.js')).state.tabs.values();
    const { term } = tab.view;
    return { to: term.getSelectionPosition().end.y, cursor: term.buffer.active.baseY + term.buffer.active.cursorY };
  });
  assert.equal(to, cursor, 'it ends at the prompt, not on the empty rows under it');
  const field = await app.eval(async t => {
    const [tab] = (await t.import('store.js')).state.tabs.values();
    tab.view.term.clearSelection();
    const input = globalThis.document.createElement('input');
    input.value = 'some words';
    globalThis.document.body.append(input);
    input.focus();
    t.fromHost('menu:command', { id: 'selectAllText' });
    const part = [input.selectionStart, input.selectionEnd];
    input.remove();
    return part;
  });
  assert.deepEqual(field, [0, 'some words'.length]);
  assert.equal(await selected(), 0);
});

step('an unknown command does nothing', async () => {
  const before = await terminals();
  await pick('constructor');
  await pick('nothing');
  await new Promise(resolve => setTimeout(resolve, NOTHING_MS));
  assert.deepEqual(await terminals(), before);
  assert.equal(await settingsOpen(), false);
});

/** Presses a comma in the terminal, and says whether the page took it and what was typed. @param {object} held */
const comma = held => app.eval(async (t, held) => {
  const { state } = await t.import('store.js');
  const [tab] = state.tabs.values();
  const typed = [];
  const listener = tab.view.term.onData(data => typed.push(data));
  const init = { key: ',', code: 'Comma', keyCode: 188, bubbles: true, cancelable: true, ...held };
  tab.view.term.textarea.dispatchEvent(new globalThis.KeyboardEvent('keydown', init));
  tab.view.term.textarea.dispatchEvent(new globalThis.KeyboardEvent('keypress', { ...init, charCode: 44 }));
  listener.dispose();
  return typed;
}, held);

step('Cmd+, in a terminal types nothing and leaves Settings to the menu, which opens it once', async () => {
  assert.deepEqual(await comma({ metaKey: true }), []);
  assert.equal(await settingsOpen(), false);
  await pick('settings');
  await app.waitFor(SETTINGS);
  await pick('settings');
  await until(async () => !await settingsOpen(), 'Settings closed, as its shortcut does');
});

step('Ctrl+, in a terminal still opens Settings', async () => {
  assert.deepEqual(await comma({ ctrlKey: true }), []);
  await until(settingsOpen, 'Settings open');
});
