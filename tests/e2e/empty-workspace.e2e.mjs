// What a workspace with no terminals shows, and that opening one from it puts a terminal there and the page goes.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/panes.js css/settings.css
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

/** The empty workspace's page: its text and buttons, and how many terminals the workspace has. */
const page = () => app.eval(async t => {
  const { state, tabsOf, wsById } = await t.import('store.js');
  const empty = t.$('.ws-layer.active .empty');
  return {
    text: empty?.querySelector('p')?.textContent.trim() ?? null,
    buttons: [...(empty?.querySelectorAll('button') ?? [])].map(b => b.textContent.trim()),
    tabs: tabsOf(wsById(state.activeId)).length,
  };
});

/** Waits until a check holds. @template T @param {() => Promise<T>} read @param {(seen: T) => boolean} ok @param {string} what */
async function until(read, ok, what) {
  const end = Date.now() + 20000;
  let seen;
  while (Date.now() < end) {
    seen = await read();
    if (ok(seen)) return seen;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`${what}: ${JSON.stringify(seen)}`);
}

before(async () => {
  app = await startApp({ name: 'empty-workspace' });
  await app.waitFor('.pane .xterm');
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
    const { createWorkspace, START_WITH } = await t.import('workspaces.js');
    createWorkspace({ name: 'empty', startWith: START_WITH.empty });
  });
});

after(async () => { await app?.stop({ failed }); });

step('a workspace with no terminals says so, with New terminal', async () => {
  const seen = await until(page, p => p.text !== null, 'no empty page');
  assert.equal(seen.text, 'No terminals in this workspace');
  assert.deepEqual(seen.buttons, ['New terminal']);
  assert.equal(seen.tabs, 0);
  await app.screenshot('empty');
});

step('New terminal opens one there, and the page goes', async () => {
  await app.click('.ws-layer.active .empty button');
  const seen = await until(page, p => p.tabs === 1 && p.text === null, 'no terminal opened');
  assert.equal(seen.tabs, 1);
});
