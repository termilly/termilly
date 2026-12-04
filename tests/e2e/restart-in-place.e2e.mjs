// A terminal started over in place (issue #114): Restart (a local shell) or Reconnect (SSH) in its menu ends what runs
// there and starts the same profile again in the same terminal, its output kept and a stalled program's own screen
// left. The old shell's late end must not close the terminal or say it exited. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/reconnect.js js/tabmenu.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

let app;
let failed = false;
/** What the old output is marked with, to find it after the restart. */
const KEPT = 'KEPT-BEFORE-RESTART';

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

/** The terminal's whole buffer, as text. */
const text = () => app.eval(async t => {
  const { state } = await t.import('store.js');
  const { term } = [...state.tabs.values()][0].view;
  const buffer = term.buffer.active;
  return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true) ?? '').join('\n');
});

/** The shell's process id, as it says itself. */
async function shellPid() {
  const marker = `PID${Date.now()}`;
  await app.eval(async (t, marker) => {
    const { state } = await t.import('store.js');
    const { send } = await t.import('host.js');
    const { PAGE } = await t.import('protocol.js');
    send(PAGE.input, { id: [...state.tabs.values()][0].id, data: `echo ${marker}-$$\r` });
  }, marker);
  const found = new RegExp(`^${marker}-([0-9]+)`, 'm');
  await until(async () => found.test(await text()), 'the shell says its pid');
  return found.exec(await text())[1];
}

/** The terminal's menu row labels; with `click`, clicks that one. */
const menu = (click = null) => app.eval(async (t, click) => {
  const { state } = await t.import('store.js');
  (await t.import('tabmenu.js')).openTabMenu([...state.tabs.values()][0], { x: 40, y: 40 });
  const rows = t.$$('.context-menu .menu-row');
  const labels = rows.map(r => r.querySelector('.menu-label').textContent.trim());
  if (click) rows[labels.indexOf(click)].click();
  else (await t.import('popups.js')).closeAll();
  return labels;
}, click);

before(async () => {
  app = await startApp({ name: 'restart-in-place' });
  await app.waitFor('.pane .xterm');
});

after(async () => { await app?.stop({ failed }); });

step('a local terminal has Restart in its menu, not Reconnect', async () => {
  const labels = await menu();
  assert.ok(labels.includes('Restart'));
  assert.ok(!labels.includes('Reconnect'));
});

step('Restart starts a new shell in the same terminal, the output kept and the stalled program\'s screen left', async () => {
  const before = await shellPid();
  await app.eval(async (t, kept) => {
    const { state } = await t.import('store.js');
    const { term } = [...state.tabs.values()][0].view;
    await new Promise(r => term.write(`${kept}\r\n`, r));
    // As a full-screen program (btop) that stalled: its own screen and the mouse.
    await new Promise(r => term.write('\x1b[?1049h\x1b[?1003h', r));
  }, KEPT);
  await menu('Restart');
  const after = await shellPid();
  assert.notEqual(after, before, 'a new shell');
  // The old shell's end comes late: give it time to arrive, then the terminal must still be open and running.
  await new Promise(resolve => setTimeout(resolve, 2000));
  const now = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const tabs = [...state.tabs.values()];
    return { tabs: tabs.length, exited: !!tabs[0].exited, buffer: tabs[0].view.term.buffer.active.type };
  });
  assert.deepEqual(now, { tabs: 1, exited: false, buffer: 'normal' });
  const all = await text();
  assert.ok(all.includes(KEPT), 'the output before it is kept');
  assert.ok(!all.includes('process exited'), 'the old shell\'s end isn\'t told');
});

step('an agent waiting to resume after the background host is typed after a restart too, and a serial port has no Restart', async () => {
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()][0];
    tab.start = { ...tab.start, afterHost: 'echo RESUMED-$((40+2))' };
  });
  await menu('Restart');
  await until(async () => /^RESUMED-42/m.test(await text()), 'the agent\'s command is typed in the new shell');
  const serial = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { canStartOver } = await t.import('reconnect.js');
    const tab = [...state.tabs.values()][0];
    const real = state.profiles;
    state.profiles = [...real, { id: 'serial-x', name: 'COM9', source: 'serial' }];
    const can = canStartOver({ ...tab, profile: 'serial-x' });
    state.profiles = real;
    return can;
  });
  assert.equal(serial, false);
});

step('a terminal with an agent running has neither Restart nor Reconnect: it would end the agent\'s session', async () => {
  const [byHooks, byProgram, alertOnly, after] = await app.eval(async t => {
    const { state } = await t.import('store.js');
    const { canStartOver } = await t.import('reconnect.js');
    const { AGENT_SOURCE, AGENT_STATE } = await t.import('constants.js');
    const tab = [...state.tabs.values()][0];
    return [
      canStartOver({ ...tab, agent: { state: AGENT_STATE.idle, source: AGENT_SOURCE.hooks } }),
      canStartOver({ ...tab, agent: null, interactive: 'codex' }),
      // A plain shell's output alert isn't an agent.
      canStartOver({ ...tab, agent: { state: AGENT_STATE.attention, source: AGENT_SOURCE.alert }, interactive: null }),
      canStartOver({ ...tab, agent: null, interactive: null }),
    ];
  });
  assert.deepEqual({ byHooks, byProgram, alertOnly, after }, { byHooks: false, byProgram: false, alertOnly: true, after: true });
});
