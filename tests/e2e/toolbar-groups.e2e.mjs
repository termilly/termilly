// The title bar's buttons dock in two groups of their own, end to end: New terminal, Split right and Split down always
// move together, whichever of them is dragged, the rest move without them, a button's right-click pins it to the
// Quick bar, a fresh profile keeps them
// apart across a restart, groups on one edge sit side by side, and Minimal's dock takes them all and gives them back.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/toolbar.js js/barplace.js css/titlebar.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';
import { PIN, TOOLBAR_ROWS } from './buttonmenu.mjs';

/** The groups by id: New terminal with the splits, then the rest. */
const TERM = 'terminal-tools';
const MAIN = 'main-tools';
const GROUPS = [TERM, MAIN];
/** New terminal's group's buttons, any of which moves it. */
const NEW_BUTTON = '#new-button';
const RIGHT_BUTTON = '[data-command="splitRight"]';
const DOWN_BUTTON = '[data-command="splitDown"]';
const TERM_BUTTONS = [NEW_BUTTON, RIGHT_BUTTON, DOWN_BUTTON];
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

/** The groups' names in the saved places and order (js/toolbar.js): the rest's place is saved on its own. */
const SAVED_NAMES = { [TERM]: 'terminal', [MAIN]: 'rest' };

/**
 * Puts a group on an edge as saved state, last among the groups there: the setup for steps about something else (the
 * drag itself has steps of its own).
 * @param {string} group @param {string} side @param {string} [beside] on the top edge, which side of the search box
 */
const dockAt = (group, side, beside) => app.eval(async (t, name, side, beside, names) => {
  const { state } = await t.import('store.js');
  const { DEFAULT_AT, LEFT_AT, lastIn, sequenceOf } = await t.import('barplace.js');
  const place = { side, beside, at: beside === 'left' ? LEFT_AT : DEFAULT_AT[side] };
  if (name === 'rest') state.toolbar = place;
  else state.toolPlaces = { ...state.toolPlaces, [name]: place };
  state.toolOrder = lastIn(sequenceOf(state.toolOrder, names), name);
  (await t.import('toolbar.js')).initToolbar();
}, SAVED_NAMES[group], side, beside, Object.values(SAVED_NAMES));

/** What a right-click on one of a group's buttons offers, by label; the menu is closed again. @param {string} group @param {string} button */
const menuOf = async (group, button) => {
  const labels = await app.eval((t, group, button) => {
    t.contextmenu(`#${group} ${button}`);
    return t.$$('.context-menu .menu-row').map(r => r.querySelector('.menu-label').textContent.trim());
  }, group, button);
  await app.key('.context-menu .menu-row', 'Escape');
  return labels;
};

/** Where each group is: what it's in, its edge and its box, by id. */
const where = () => app.eval((t, ids) => Object.fromEntries(ids.map(id => {
  const el = t.$(`#${id}`);
  const box = el.getBoundingClientRect();
  const parent = el.parentElement;
  return [id, { in: parent.className, side: el.dataset.side, left: box.left, right: box.right, top: box.top, bottom: box.bottom }];
})), GROUPS);

/** Just the parent and edge of each group, for comparing what stayed. @param {Record<string, any>} w */
const spots = w => Object.fromEntries(Object.entries(w).map(([id, g]) => [id, `${g.in}/${g.side}`]));

/** Which group each of New terminal's and the splits' buttons is in. */
const termButtonGroups = () => app.eval((t, buttons) => buttons.map(b => t.$(`#titlebar ${b}, .bar-dock ${b}`)?.closest('.toolbar')?.id), TERM_BUTTONS);

/** Whether the two groups don't cover each other. @param {Record<string, any>} w */
const apart = w => {
  const x = w[TERM], y = w[MAIN];
  return !(x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom);
};

/**
 * Drags a group by one of its buttons with the pointer, through the given points (page pixels), and lets go. The page
 * can't capture a pointer no real mouse pressed, so capturing does nothing here. It first goes past the few pixels that
 * keep a click a click.
 * @param {string} group
 * @param {[number, number][]} points
 * @param {string} [buttonSelector]
 */
const drag = (group, points, buttonSelector = 'button') => app.eval((t, group, points, buttonSelector, past) => {
  const doc = globalThis.document;
  doc.body.setPointerCapture = () => {};
  const button = t.$(`#${group} ${buttonSelector}`);
  const box = button.getBoundingClientRect();
  const from = [box.left + box.width / 2, box.top + box.height / 2];
  const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
  button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(from)));
  for (const point of [[from[0] + past, from[1] + past], ...points]) {
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(point)));
  }
  globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(points[points.length - 1])));
}, group, points, buttonSelector, DRAG_PAST_PX);

/** The window's size. */
const windowSize = () => app.eval(() => ({ w: globalThis.innerWidth, h: globalThis.innerHeight }));

/** The middle of a group along a row (x). @param {{ left: number, right: number }} g */
const middle = g => (g.left + g.right) / 2;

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

step('a new installation has both groups left of the search box, as far from the left edge as from the top and bottom', async () => {
  const w = await where();
  for (const id of GROUPS) assert.equal(w[id].in, TITLE_LEFT, id);
  assert.ok(w[TERM].left < w[MAIN].left, 'New terminal and the splits come first');
  const bar = await app.eval(t => t.$('#titlebar').getBoundingClientRect().height);
  assert.equal(w[TERM].left, w[TERM].top, 'left as top');
  assert.equal(w[TERM].left, bar - w[TERM].bottom, 'left as bottom');
  await app.screenshot('fresh-toolbar');
});

step('New terminal and the splits are one group, right beside the rest', async () => {
  assert.deepEqual(await termButtonGroups(), [TERM, TERM, TERM]);
  const w = await where();
  for (const id of GROUPS) assert.equal(w[id].in, TITLE_LEFT, id);
  assert.ok(apart(w));
  const gap = w[MAIN].left - w[TERM].right;
  assert.ok(gap >= 0 && gap < 24, `they touch (gap ${gap})`);
});

step('a right-click on any button has the toolbar\'s menu, with pinning it first, and nothing moves', async () => {
  const was = spots(await where());
  for (const [group, button] of [[TERM, NEW_BUTTON], [TERM, RIGHT_BUTTON], [TERM, DOWN_BUTTON], [MAIN, 'button']]) {
    assert.deepEqual(await menuOf(group, button), [PIN, ...TOOLBAR_ROWS], `${group} ${button}`);
  }
  assert.deepEqual(spots(await where()), was);
});

step('dragged by any of the three buttons, all three go, and the rest stay', async () => {
  const { w, h } = await windowSize();
  for (const [button, point, spot] of [
    [NEW_BUTTON, [Math.round(w * 0.2), h - NEAR_EDGE_PX], `${STRIP}/bottom`],
    [RIGHT_BUTTON, [NEAR_EDGE_PX, Math.round(h / 2)], `${STRIP}/left`],
    [DOWN_BUTTON, [w - NEAR_EDGE_PX, Math.round(h / 2)], `${STRIP}/right`],
  ]) {
    const was = spots(await where());
    await drag(TERM, [[Math.round(w / 2), Math.round(h / 2)], point], button);
    const now = spots(await where());
    assert.equal(now[TERM], spot, button);
    assert.equal(now[MAIN], was[MAIN], `the rest stayed when ${button} was dragged`);
    assert.deepEqual(await termButtonGroups(), [TERM, TERM, TERM], `all three moved with ${button}`);
  }
});

step('the rest move without the three', async () => {
  const was = spots(await where());
  await dockAt(MAIN, 'top', 'left');
  const now = spots(await where());
  assert.equal(now[MAIN], `${TITLE_LEFT}/top`);
  assert.equal(now[TERM], was[TERM]);
});

step('on one edge the groups sit side by side, and a dragged one passes the other', async () => {
  for (const id of GROUPS) await dockAt(id, 'bottom');
  let g = await where();
  for (const id of GROUPS) assert.equal(g[id].side, 'bottom', id);
  assert.ok(apart(g), JSON.stringify(g));
  assert.ok(g[TERM].right <= g[MAIN].left, 'the one docked last goes after');
  const { h } = await windowSize();
  const y = h - NEAR_EDGE_PX;
  await drag(TERM, [[middle(g[MAIN]), y], [Math.round(g[MAIN].right + (g[TERM].right - g[TERM].left) * 2), y]], DOWN_BUTTON);
  g = await where();
  assert.ok(g[MAIN].right <= g[TERM].left, `passed the rest: ${JSON.stringify(g)}`);
  assert.ok(apart(g));
});

step('the divider shows only while the groups touch', async () => {
  const divider = id => app.eval((t, id) => globalThis.getComputedStyle(t.$(`#${id}`), '::before').visibility, id);
  for (const id of GROUPS) await dockAt(id, 'bottom');
  assert.equal(await divider(MAIN), 'visible');
  const g = await where();
  const { w, h } = await windowSize();
  await drag(MAIN, [[middle(g[MAIN]), h - NEAR_EDGE_PX], [w - NEAR_EDGE_PX * 2, h - NEAR_EDGE_PX]]);
  assert.equal((await where())[MAIN].side, 'bottom');
  assert.equal(await divider(MAIN), 'hidden');
});

step('Minimal takes both groups into its dock and Normal gives them back', async () => {
  await dockAt(TERM, 'right');
  const setLayout = layout => app.eval(async (t, layout) => {
    (await t.import('preferences.js')).updateSettings('interface', { layout, minimalButtons: 'dock' });
  }, layout);
  const was = spots(await where());
  await setLayout('minimal');
  await app.waitFor('#dock:not([hidden])');
  assert.deepEqual(await app.eval(t => t.$$('#dock .toolbar').map(el => el.id)), GROUPS);
  await setLayout('normal');
  await app.waitFor('#dock:not([hidden])', { gone: true });
  assert.deepEqual(spots(await where()), was);
});

/**
 * Starts over as a profile saved before the three moved together: their old places and the rest's, but none for the
 * group; then saved and the app restarted.
 * @param {Record<string, any>} toolPlaces
 * @param {Record<string, any>} toolbar
 */
async function upgradeFrom(toolPlaces, toolbar) {
  await app.eval(async (t, toolPlaces, toolbar) => {
    const { state } = await t.import('store.js');
    state.toolPlaces = toolPlaces;
    state.toolbar = toolbar;
    state.toolOrder = [];
    (await t.import('toolbar.js')).initToolbar();
  }, toolPlaces, toolbar);
  await saveNow();
  const { dataDir } = app;
  await app.stop({ keepData: true });
  await start(dataDir);
}

step('upgraded, the three start where they were docked, not where the rest are, and stay there', async () => {
  const left = { side: 'left', at: 0 };
  await upgradeFrom({ newTerminal: left, splitRight: left, splitDown: left }, { side: 'top', beside: 'right', at: 1 });
  const now = spots(await where());
  assert.equal(now[TERM], `${STRIP}/left`);
  assert.equal(now[MAIN], `${TITLE_RIGHT}/top`);
});

step('upgraded from differing old places, New terminal\'s wins, or the first split\'s with a valid one', async () => {
  await upgradeFrom({ newTerminal: { side: 'bottom' }, splitRight: { side: 'left' }, splitDown: { side: 'right' } }, { side: 'top' });
  assert.equal(spots(await where())[TERM], `${STRIP}/bottom`);
  await upgradeFrom({ newTerminal: { side: 'nowhere' }, splitRight: { side: 'right' }, splitDown: { side: 'left' } }, { side: 'top' });
  assert.equal(spots(await where())[TERM], `${STRIP}/right`);
});

step('a place saved for the group itself wins over the old ones', async () => {
  const left = { side: 'left', at: 0 };
  await upgradeFrom({ terminal: { side: 'bottom', at: 0.5 }, newTerminal: left, splitRight: left, splitDown: left }, { side: 'top' });
  assert.equal(spots(await where())[TERM], `${STRIP}/bottom`);
});

step('on a fresh profile, moving the rest first leaves the three where they were after a restart', async () => {
  await app.stop({ failed });
  await start();
  await dockAt(MAIN, 'left');
  await dockAt(TERM, 'bottom');
  await saveNow();
  const { dataDir } = app;
  await app.stop({ keepData: true });
  await start(dataDir);
  const now = spots(await where());
  assert.equal(now[MAIN], `${STRIP}/left`);
  assert.equal(now[TERM], `${STRIP}/bottom`);
  assert.deepEqual(await termButtonGroups(), [TERM, TERM, TERM]);
});
