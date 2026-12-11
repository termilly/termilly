// The window's status bar: Termilly's version first (and no longer in the title bar), and a shell's own bar only when
// it has something of its own to say: that it left the workspace's folder, with the way back.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/windowbar.js js/statusbar.js js/statusplace.js js/statusgit.js js/update.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const WINDOW_BAR = '#window-statusbar';
const TERMINAL_BAR = '.pane .pane-statusbar';
const OUTSIDE = `${TERMINAL_BAR} .sb-outside`;
/** A folder that is surely not the workspace's. */
const ELSEWHERE = '/tmp';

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

/** Types a line into the first terminal. @param {string} line */
const type = line => app.eval(async (t, data) => {
  const { state } = await t.import('store.js');
  const { send } = await t.import('host.js');
  const { PAGE } = await t.import('protocol.js');
  send(PAGE.input, { id: [...state.tabs.values()][0].id, data });
}, `${line}\r`);

/**
 * Makes the folder the first terminal's shell is in its workspace's folder (a new workspace has none, and so nothing to
 * leave). Returns that folder, once the shell said where it is.
 */
const workspaceHere = () => until(() => app.eval(async t => {
  const { state, wsById, emit, EVENTS } = await t.import('store.js');
  const tab = [...state.tabs.values()][0];
  if (!tab.cwd) return null;
  /** @type {any} */ (wsById(tab.wsId)).cwd = tab.cwd;
  emit(EVENTS.workspaces);
  return tab.cwd;
}), 'the shell’s folder');

/** Whether the first terminal's own bar shows. */
const terminalBarShown = () => app.eval((t, s) => { const bar = t.$(s); return !!bar && !bar.hidden; }, TERMINAL_BAR);

before(async () => {
  app = await startApp({ name: 'window-statusbar' });
  await app.waitFor('.pane .xterm');
});

after(async () => { await app?.stop({ failed }); });

step('the window’s bar starts with the version, which the title bar no longer has', async () => {
  const first = await until(() => app.eval((t, s) => t.$(`${s} > .sb-item`)?.textContent, WINDOW_BAR), 'the bar’s first item');
  assert.match(first, /^\d+\.\d+/);
  assert.equal(await app.eval((t, s) => t.$(`${s} > .sb-item`).classList.contains('sb-version'), WINDOW_BAR), true);
  assert.equal(await app.eval(t => !!t.$('#titlebar #app-version, #titlebar .brand-version')), false);
});

step('a shell in the workspace’s folder has no bar of its own', async () => {
  assert.equal(await terminalBarShown(), false);
});

step('a shell that leaves the workspace’s folder says so in its bar, and the click offers the way back', async () => {
  // A line first, so the shell says where it is.
  await type('true');
  const home = await workspaceHere();
  assert.notEqual(home, ELSEWHERE);
  assert.equal(await terminalBarShown(), false);
  await type(`cd ${ELSEWHERE}`);
  const name = await until(() => app.eval((t, s) => t.$(s)?.textContent, OUTSIDE), 'the notice in the terminal’s bar');
  assert.equal(name.trim(), ELSEWHERE.slice(1));
  await app.screenshot('outside-notice');
  await app.eval((t, s) => t.$(s).click(), OUTSIDE);
  const row = await until(() => app.eval(t => t.$('.context-menu .menu-row .menu-label')?.textContent), 'the menu with the way back');
  assert.match(row, /^Go back to /);
  await app.eval(t => t.$('.context-menu .menu-row').click());
  await until(async () => !(await terminalBarShown()), 'the bar gone again, back in the workspace’s folder');
});
