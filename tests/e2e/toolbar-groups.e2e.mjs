// The title bar's buttons dock in groups of their own, end to end: New terminal, Split right and Split down each move
// alone while the others stay where they were, the rest move without them, a fresh profile keeps them apart across a
// restart, groups on one edge sit side by side, and Minimal's dock takes them all and gives them back.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/toolbar.js js/barplace.js css/titlebar.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';

/** The groups by id: the three single buttons, then the rest. */
const NEW = 'new-terminal-tools';
const RIGHT = 'split-right-tools';
const DOWN = 'split-down-tools';
const MAIN = 'main-tools';
const GROUPS = [NEW, RIGHT, DOWN, MAIN];
const TITLE_RIGHT = 'tb-side tb-right';
const TITLE_LEFT = 'tb-side tb-left';
const STRIP = 'bar-dock';
/** The file the page's saved state goes to (WorkspaceStore.cs). */
const SAVED_FILE = 'workspaces.tmw';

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

/** Docks a group from its right-click menu. @param {string} group @param {string} label */
const dockFromMenu = (group, label) => app.eval((t, group, label) => {
  t.contextmenu(`#${group} button`);
  const row = t.$$('.context-menu .menu-row').find(r => r.querySelector('.menu-label').textContent.trim() === label);
  if (!row) throw new Error(`no menu row ${label}`);
  row.click();
}, group, label);

/** Where each group is: what it's in, its edge and its box, by id. */
const where = () => app.eval((t, ids) => Object.fromEntries(ids.map(id => {
  const el = t.$(`#${id}`);
  const box = el.getBoundingClientRect();
  const parent = el.parentElement;
  return [id, { in: parent.className, side: el.dataset.side, left: box.left, right: box.right, top: box.top, bottom: box.bottom }];
})), GROUPS);

/** Just the parent and edge of each group, for comparing what stayed. @param {Record<string, any>} w */
const spots = w => Object.fromEntries(Object.entries(w).map(([id, g]) => [id, `${g.in}/${g.side}`]));

/** Whether no two of the given groups cover each other. @param {Record<string, any>} w @param {string[]} ids */
function apart(w, ids) {
  for (const a of ids) {
    for (const b of ids) {
      if (a === b) continue;
      const x = w[a], y = w[b];
      if (x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom) return false;
    }
  }
  return true;
}

/** Saves the page's state now and waits until it's on disk. */
async function saveNow() {
  const file = path.join(app.dataDir, SAVED_FILE);
  const before = (await stat(file).catch(() => null))?.mtimeMs ?? 0;
  await app.eval(async t => (await t.import('store.js')).saveNow());
  await until(async () => ((await stat(file).catch(() => null))?.mtimeMs ?? 0) > before, 'the state saved');
}

/** Starts the app, on the given data to restart it. @param {string} [dataDir] */
async function start(dataDir) {
  app = await startApp({ name: 'toolbar-groups', dataDir });
  await app.waitFor('.pane .xterm');
  await skipTour(app);
}

before(() => start());

after(async () => { await app?.stop({ failed }); });

step('New terminal and the splits start right beside the rest, as one bar', async () => {
  const w = await where();
  for (const id of GROUPS) assert.equal(w[id].in, TITLE_RIGHT, id);
  assert.ok(apart(w, GROUPS));
  for (const [a, b] of [[NEW, RIGHT], [RIGHT, DOWN], [DOWN, MAIN]]) {
    const gap = w[b].left - w[a].right;
    assert.ok(gap >= 0 && gap < 24, `${a} and ${b} touch (gap ${gap})`);
  }
});

step('each of the three moves alone, and the others stay where they were', async () => {
  for (const [id, label, side] of [[NEW, 'Dock on the left', 'left'], [RIGHT, 'Dock at the bottom', 'bottom'], [DOWN, 'Dock on the right', 'right']]) {
    const was = spots(await where());
    await dockFromMenu(id, label);
    const now = spots(await where());
    assert.equal(now[id], `${STRIP}/${side}`, id);
    for (const other of GROUPS.filter(g => g !== id)) assert.equal(now[other], was[other], `${other} stayed when ${id} moved`);
  }
});

step('the rest move without the three', async () => {
  const was = spots(await where());
  await dockFromMenu(MAIN, 'Dock at the top, left of the search box');
  const now = spots(await where());
  assert.equal(now[MAIN], `${TITLE_LEFT}/top`);
  for (const id of [NEW, RIGHT, DOWN]) assert.equal(now[id], was[id], id);
});

step('groups on one edge sit side by side, neither over another', async () => {
  for (const id of GROUPS) await dockFromMenu(id, 'Dock at the bottom');
  const w = await where();
  for (const id of GROUPS) assert.equal(w[id].side, 'bottom', id);
  assert.ok(apart(w, GROUPS), JSON.stringify(w));
});

step('Minimal takes every group into its dock and Normal gives them back', async () => {
  await dockFromMenu(NEW, 'Dock on the right');
  const setLayout = layout => app.eval(async (t, layout) => {
    (await t.import('preferences.js')).updateSettings('interface', { layout });
  }, layout);
  const was = spots(await where());
  await setLayout('minimal');
  await app.waitFor('#dock:not([hidden])');
  assert.deepEqual(await app.eval(t => t.$$('#dock .toolbar').map(el => el.id)), GROUPS);
  await setLayout('normal');
  await app.waitFor('#dock:not([hidden])', { gone: true });
  assert.deepEqual(spots(await where()), was);
});

step('on a fresh profile, moving the rest first leaves the three where they were after a restart', async () => {
  await app.stop({ failed });
  await start();
  await dockFromMenu(MAIN, 'Dock on the left');
  await saveNow();
  const { dataDir } = app;
  await app.stop({ keepData: true });
  await start(dataDir);
  const now = spots(await where());
  assert.equal(now[MAIN], `${STRIP}/left`);
  for (const id of [NEW, RIGHT, DOWN]) assert.equal(now[id], `${TITLE_RIGHT}/top`, id);
});
