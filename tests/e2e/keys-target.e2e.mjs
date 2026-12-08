// A terminal shortcut acts on the terminal the key was pressed in, not on the one its workspace has in front: a team
// member's terminal on its run's page or window holds the keys while the workspace remembers another (js/keycommands.js).
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/main.js js/keycommands.js js/hints.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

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

/** Whether each terminal, by name, has text selected. */
const selected = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  return Object.fromEntries([...state.tabs.values()].map(tab => [tab.name, !!tab.view?.term.hasSelection()]));
});

before(async () => {
  app = await startApp({ name: 'keys-target' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { newTab } = await t.import('panes.js');
    [...state.tabs.values()][0].name = 'mine';
    newTab({ name: 'member' });
  });
  await until(() => app.eval(t => t.$$('.pane .xterm').length === 2), 'two terminals');
});

after(async () => { await app?.stop({ failed }); });

step('Ctrl+Shift+A selects in the terminal the key was pressed in, though its workspace has another in front', async () => {
  await app.eval(async t => {
    const { state, wsById } = await t.import('store.js');
    const tabs = [...state.tabs.values()];
    const mine = tabs.find(x => x.name === 'mine');
    const member = tabs.find(x => x.name === 'member');
    for (const tab of tabs) tab.view.term.write('some text to select\r\n');
    // As on a run's page: the member's terminal has the keys, the workspace still remembers the user's own.
    member.view.term.focus();
    wsById(mine.wsId).focusId = mine.id;
    member.view.term.textarea.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'A', code: 'KeyA', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  });
  await until(async () => (await selected()).member, 'the member\'s terminal has its text selected');
  assert.equal((await selected()).mine, false, 'the other terminal is left alone');
});

step('a split pressed in a terminal its workspace doesn\'t have in front makes no split beside another', async () => {
  const panes = () => app.eval(t => t.$$('.pane .xterm').length);
  const before = await panes();
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const member = [...state.tabs.values()].find(x => x.name === 'member');
    member.view.term.textarea.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: '+', code: 'Equal', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  });
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.equal(await panes(), before);
});

/** The keys of Close and Rename, as their events. */
const CLOSE = { key: 'W', code: 'KeyW', ctrlKey: true, shiftKey: true };
const RENAME = { key: 'R', code: 'KeyR', ctrlKey: true, shiftKey: true };
/** How long a shortcut that should do nothing gets to do something. */
const NOTHING_MS = 500;

/** A terminal's id, by its name. @param {string} name */
const idOf = name => app.eval(async (t, name) => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].find(x => x.name === name)?.id;
}, name);

/** Presses keys in a terminal, by its name. @param {string} name @param {object} keys */
const pressIn = (name, keys) => app.eval(async (t, name, keys) => {
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(x => x.name === name);
  tab.view.term.textarea.dispatchEvent(new globalThis.KeyboardEvent('keydown', { ...keys, bubbles: true, cancelable: true }));
}, name, keys);

/** The terminals' names, in order, how many names are being edited, and whether the user is told why one stays open. */
const terminals = () => app.eval(async t => {
  const { IN_A_RUN } = await t.import('closeterminal.js');
  const { state } = await t.import('store.js');
  return { names: [...state.tabs.values()].map(tab => tab.name).sort(), renaming: t.$$('.rename-input').length, told: t.$$('.toast').some(toast => toast.textContent.includes(IN_A_RUN)) };
});

/** Close and Rename pressed in a terminal change nothing, there or in the workspace's own. @param {string} name */
async function leftAlone(name) {
  const before = await terminals();
  assert.ok(before.names.includes(name));
  for (const keys of [RENAME, CLOSE]) {
    await pressIn(name, keys);
    await new Promise(resolve => setTimeout(resolve, NOTHING_MS));
    assert.deepEqual(await terminals(), before);
  }
}

step('Close and Rename pressed in the terminal of a team member leave it and the one in front alone', async () => {
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    [...state.tabs.values()].find(x => x.name === 'member').team = { run: 'r1', member: 'b1' };
  });
  await leftAlone('member');
});

step('Close and Rename pressed in Scratch leave it and the one in front alone', async () => {
  await app.eval(async t => (await t.import('scratch.js')).toggleScratch());
  await app.waitFor('.scratch-float .xterm');
  await leftAlone('Scratch');
  await app.eval(async t => (await t.import('scratch.js')).toggleScratch());
});

step('Rename and Close pressed in an ordinary terminal are for it', async () => {
  await pressIn('mine', RENAME);
  const field = `.pane[data-tab="${await idOf('mine')}"] .rename-input`;
  await app.waitFor(field);
  await app.key(field, 'Escape');
  await until(async () => (await terminals()).renaming === 0, 'the name is no longer edited');
  await pressIn('mine', CLOSE);
  await until(async () => !(await terminals()).names.includes('mine'), 'the terminal is closed');
});

step('a split in an empty workspace opens a terminal', async () => {
  await app.eval(async t => {
    const { createWorkspace } = await t.import('workspaces.js');
    createWorkspace({ name: 'empty', startWith: 'empty' });
  });
  const inEmpty = () => app.eval(async t => {
    const { state } = await t.import('store.js');
    const ws = state.workspaces.find(w => w.name === 'empty');
    return [...state.tabs.values()].filter(tab => tab.wsId === ws.id).length;
  });
  assert.equal(await inEmpty(), 0);
  await app.eval(t => {
    t.$('body').dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: '+', code: 'Equal', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  });
  await until(async () => await inEmpty() === 1, 'a terminal in the empty workspace');
});
