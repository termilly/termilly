// How going to another workspace moves (Settings › Appearance › Layout › Workspaces): the new one grows into
// place, the one left is out of sight after it, and turned off nothing is animated.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/workspaceswitch.js js/workspacelayer.js js/panes.js css/panes.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

let app;
let failed = false;

/** A test that marks the run failed when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    throw e;
  }
});

/** Clicks a control in Settings › Appearance › Layout, as the user does. @param {string} selector */
const clickSetting = selector => app.eval(async (t, selector) => {
  (await t.import('settings.js')).openSettings('appearance-layout');
  await t.waitFor(selector);
  t.click(selector);
  await new Promise(r => setTimeout(r, 100));
  (await t.import('settings/page.js')).closeSettings();
}, selector);

/** Goes to the workspace at a place in the list: how both layers start (held at their first frame), then what's left once it's over. @param {number} to */
const goTo = to => app.eval(async (t, to) => {
  const { state } = await t.import('store.js');
  const { switchWorkspace } = await t.import('panes.js');
  const from = state.activeId;
  const layer = id => t.$(`.ws-layer[data-ws="${id}"]`);
  const id = state.workspaces[to].id;
  switchWorkspace(id);
  const own = [layer(id), layer(from)].flatMap(el => el.getAnimations().filter(a => a.effect.target === el));
  const style = el => globalThis.getComputedStyle(el);
  for (const a of own) { a.pause(); a.currentTime = 0; }
  const start = { animations: own.length, transform: style(layer(id)).transform, opacity: style(layer(id)).opacity, leftVisible: style(layer(from)).visibility };
  for (const a of own) a.finish();
  await new Promise(r => setTimeout(r, 100));
  return { ...start, after: { shown: style(layer(id)).visibility, left: style(layer(from)).visibility, transform: style(layer(id)).transform } };
}, to);

const SWITCH = '.switch[data-setting="interface.workspaceAnimation"]';
const OVER = { shown: 'visible', left: 'hidden', transform: 'none' };

before(async () => {
  app = await startApp({ name: 'workspace-switch' });
  await app.waitFor('.pane .xterm');
  await skipTour(app);
  await app.eval(async t => (await t.import('workspaces.js')).createWorkspace({ name: 'second', stay: true }));
  await app.eval(async t => {
    const { state } = await t.import('store.js');
    (await t.import('panes.js')).switchWorkspace(state.workspaces[0].id);
  });
});

after(async () => { await app?.stop({ failed }); });

step('the new workspace grows into place, and the one left is out of sight after it', async () => {
  for (const to of [1, 0]) {
    assert.deepEqual(await goTo(to), { animations: 2, transform: 'matrix(0.96, 0, 0, 0.96, 0, 0)', opacity: '0', leftVisible: 'visible', after: OVER });
  }
});

step('turned off, the new workspace is there at once; on again, it grows into place', async () => {
  await clickSetting(SWITCH);
  assert.deepEqual(await goTo(1), { animations: 0, transform: 'none', opacity: '1', leftVisible: 'hidden', after: OVER });
  await clickSetting(SWITCH);
  assert.equal((await goTo(0)).animations, 2);
});
