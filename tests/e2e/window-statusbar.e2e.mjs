// The window's status bar: Termilly's logo (a menu) and version first (the version no longer in the title bar), and a shell's own bar only when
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
/** The bar's height, as every status bar's, and the logo's in it. */
const BAR_HEIGHT = 23;
const LOGO_SIZE = 14;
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

step('the window’s bar starts with the logo, then the version, which the title bar no longer has', async () => {
  const version = await until(() => app.eval((t, s) => t.$(`${s} > .sb-app + .sb-version`)?.textContent, WINDOW_BAR), 'the version after the logo');
  assert.match(version, /^\d+\.\d+/);
  assert.equal(await app.eval((t, s) => t.$(`${s} > .sb-item`).classList.contains('sb-app'), WINDOW_BAR), true);
  assert.equal(await app.eval(t => !!t.$('#titlebar #app-version, #titlebar .brand-version, #titlebar .logo')), false);
});

step('the logo fits the bar, whose height stays, and opens Termilly’s menu', async () => {
  const sizes = await app.eval((t, s) => {
    const box = (/** @type {string} */ q) => t.$(q).getBoundingClientRect();
    return { bar: box(s).height, logo: box(`${s} .sb-logo`).height, inside: box(`${s} .sb-logo`).top > box(s).top && box(`${s} .sb-logo`).bottom < box(s).bottom };
  }, WINDOW_BAR);
  assert.deepEqual(sizes, { bar: BAR_HEIGHT, logo: LOGO_SIZE, inside: true });
  await app.eval((t, s) => t.$(`${s} .sb-app`).click(), WINDOW_BAR);
  const rows = await until(async () => {
    const labels = await app.eval(t => Array.from(t.$$('.context-menu .menu-row .menu-label')).map(e => e.textContent));
    return labels.length ? labels : null;
  }, 'Termilly’s menu');
  assert.deepEqual(rows, ['Settings', 'Open an issue', 'Docs', 'Changelog', 'GitHub', 'Discord', 'Check for an update']);
  assert.equal(await app.eval(t => Array.from(t.$$('.context-menu .menu-row')).every(r => !!r.querySelector('svg'))), true);
  await app.screenshot('app-menu');
  await app.eval(t => t.$('.context-menu .menu-row').click());
  await app.waitFor('#settings-layer .settings');
  await app.eval(async t => (await t.import('settings.js')).toggleSettings());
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
