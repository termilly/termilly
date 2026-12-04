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
/** How far the pointer goes first, past the few pixels that keep a click a click (js/toolbar.js). */
const DRAG_PAST_PX = 12;
/** How near an edge the pointer goes to dock there. */
const NEAR_EDGE_PX = 6;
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

/**
 * Drags a group by its button with the pointer, through the given points (page pixels), and lets go. The page can't
 * capture a pointer no real mouse pressed, so capturing does nothing here. It first goes `first` (x, y) away, past
 * the few pixels that keep a click a click.
 * @param {string} group
 * @param {[number, number][]} points
 * @param {[number, number]} [first]
 */
const drag = (group, points, first = [DRAG_PAST_PX, DRAG_PAST_PX]) => app.eval((t, group, points, first) => {
  const doc = globalThis.document;
  doc.body.setPointerCapture = () => {};
  const button = t.$(`#${group} button`);
  const box = button.getBoundingClientRect();
  const from = [box.left + box.width / 2, box.top + box.height / 2];
  const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
  button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(from)));
  for (const point of [[from[0] + first[0], from[1] + first[1]], ...points]) {
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(point)));
  }
  globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(points[points.length - 1])));
}, group, points, first);

/** The window's size. */
const windowSize = () => app.eval(() => ({ w: globalThis.innerWidth, h: globalThis.innerHeight }));

/** The middle of a group along a row (x). @param {{ left: number, right: number }} g */
const middle = g => (g.left + g.right) / 2;

/**
 * Drags New terminal along the title bar, right of the search box, past Split right (all kept at the end there on a
 * fresh profile), but not past Split down.
 * @param {{ jump?: boolean }} [how]
 */
async function dragNewPastSplitRight({ jump = false } = {}) {
  const g = await where();
  const y = Math.round((g[NEW].top + g[NEW].bottom) / 2);
  // A jump goes across the row first, then straight past, as a quick hand does: no step along the way presses it
  // against Split right first.
  await drag(NEW, [[Math.round(g[RIGHT].right - 2), y]], jump ? [0, DRAG_PAST_PX] : undefined);
}

/** Whether the groups sit one after another in the given order, along a row or down a column. @param {Record<string, any>} w @param {string[]} ids @param {boolean} [down] */
const inRow = (w, ids, down = false) => ids.every((id, i) => i === 0 || (down ? w[ids[i - 1]].bottom <= w[id].top : w[ids[i - 1]].right <= w[id].left));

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

step('on a fresh profile, New terminal dragged right passes Split right, all kept at the end', async () => {
  await dragNewPastSplitRight();
  const w = await where();
  for (const id of GROUPS) assert.equal(w[id].in, TITLE_RIGHT, id);
  assert.ok(inRow(w, [RIGHT, NEW, DOWN, MAIN]), JSON.stringify(w));
});

step('with no free room, a group saved short of the end passes one at the end, and that is kept after a restart', async () => {
  const columnLeft = await app.eval(t => t.$('#titlebar .tb-right').getBoundingClientRect().left);
  await app.eval(async (t, name) => {
    const { state } = await t.import('store.js');
    state.toolPlaces = { ...state.toolPlaces, [name]: { ...state.toolPlaces[name], at: 0.5 } };
    (await t.import('toolbar.js')).initToolbar();
  }, 'newTerminal');
  let w = await where();
  assert.ok(w[NEW].left - columnLeft < 1, `no free room before them: ${w[NEW].left - columnLeft}px`);
  assert.ok(inRow(w, [NEW, RIGHT, DOWN, MAIN]), 'saved at 0.5, it sits first');
  await dragNewPastSplitRight({ jump: true });
  w = await where();
  assert.ok(inRow(w, [RIGHT, NEW, DOWN, MAIN]), JSON.stringify(w));
  await saveNow();
  const { dataDir } = app;
  await app.stop({ keepData: true });
  await start(dataDir);
  assert.ok(inRow(await where(), [RIGHT, NEW, DOWN, MAIN]), 'kept after a restart');
});

step('a group dragged toward the start passes one kept at the start', async () => {
  await dockFromMenu(NEW, 'Dock on the left');
  await dockFromMenu(RIGHT, 'Dock on the left');
  let w = await where();
  assert.ok(inRow(w, [NEW, RIGHT], true), 'the one docked last goes after');
  await drag(RIGHT, [[Math.round((w[NEW].left + w[NEW].right) / 2), Math.round(w[NEW].top + 2)]]);
  w = await where();
  assert.equal(w[RIGHT].side, 'left');
  assert.ok(inRow(w, [RIGHT, NEW], true), JSON.stringify(w));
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

step('each of the three is dragged alone, and the others stay where they were', async () => {
  const { w, h } = await windowSize();
  for (const [id, point, spot] of [
    [NEW, [Math.round(w * 0.2), h - NEAR_EDGE_PX], `${STRIP}/bottom`],
    [RIGHT, [NEAR_EDGE_PX, Math.round(h / 2)], `${STRIP}/left`],
    [DOWN, [w - NEAR_EDGE_PX, Math.round(h / 2)], `${STRIP}/right`],
  ]) {
    const was = spots(await where());
    await drag(id, [[Math.round(w / 2), Math.round(h / 2)], point]);
    const now = spots(await where());
    assert.equal(now[id], spot, id);
    for (const other of GROUPS.filter(g => g !== id)) assert.equal(now[other], was[other], `${other} stayed when ${id} was dragged`);
  }
});

step('a dragged button presses against another on its edge, and passes it once past', async () => {
  const { w, h } = await windowSize();
  const y = h - NEAR_EDGE_PX;
  await drag(DOWN, [[Math.round(w / 2), y], [Math.round(w * 0.8), y]]);
  let g = await where();
  assert.equal(g[DOWN].side, 'bottom');
  assert.ok(g[NEW].right <= g[DOWN].left, 'New terminal first, Split down after it');

  // Past New terminal to its far side: Split down goes first.
  await drag(DOWN, [[middle(g[NEW]), y], [Math.round(g[NEW].left - (g[NEW].right - g[NEW].left) * 2), y]]);
  g = await where();
  assert.ok(g[DOWN].right <= g[NEW].left, `Split down passed New terminal: ${JSON.stringify(g)}`);

  // Partway over it: pressed against it, still on its own side.
  const newLeft = g[NEW].left;
  await drag(DOWN, [[Math.round(newLeft + 4), y]]);
  g = await where();
  assert.ok(g[DOWN].right <= g[NEW].left + 1, 'not over it');
  assert.ok(Math.abs(g[NEW].left - newLeft) <= 1, 'the other stayed put');
  assert.ok(g[NEW].left - g[DOWN].right < 4, `pressed against it: ${JSON.stringify(g)}`);

  // And back past it the other way.
  await drag(DOWN, [[Math.round(g[NEW].right + (g[NEW].right - g[NEW].left) * 2), y]]);
  g = await where();
  assert.ok(g[NEW].right <= g[DOWN].left, `Split down passed back: ${JSON.stringify(g)}`);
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
  await dragNewPastSplitRight();
  await saveNow();
  const { dataDir } = app;
  await app.stop({ keepData: true });
  await start(dataDir);
  const now = spots(await where());
  assert.equal(now[MAIN], `${STRIP}/left`);
  for (const id of [NEW, RIGHT, DOWN]) assert.equal(now[id], `${TITLE_RIGHT}/top`, id);
  assert.ok(inRow(await where(), [RIGHT, NEW, DOWN]), 'the order they were dragged into is kept');
});
