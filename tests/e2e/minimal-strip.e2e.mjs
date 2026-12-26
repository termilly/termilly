// Minimal with its buttons in the strip, end to end: the title bar's buttons stay in the strip with no dock, the Quick
// bar shows after the workspace, a narrow window sends the last buttons into More and a wider one brings them back,
// one picked from More acts, and the strip's right-click switches to the dock and back. A button's right-click (More's
// and its rows' too) pins it to the Quick bar and picks the strip or the dock.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/stripbuttons.js js/minimal.js js/quickbar.js css/minimal.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until, skipTour } from './gitsteps.mjs';
import { PIN, UNPIN, IN_STRIP, IN_DOCK, MINIMAL_BUTTONS, TOOLBAR_ROWS, rightClick, menuLabels, menuCount, pick, pickPlace, quickNames, wakeDock, keepingSetup } from './buttonmenu.mjs';

/** The button these tests pin, and its name. */
const ACTIONS = '#actions-button';
const ACTIONS_NAME = 'Actions';

/** A strip narrow enough that some of the main group's buttons can't fit (px). */
const NARROW_PX = 620;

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

/** Changes interface settings the way Settings does. @param {Record<string, unknown>} patch */
const setInterface = patch => app.eval(async (t, p) => (await t.import('preferences.js')).updateSettings('interface', p), patch);
/** What the strip shows now. */
const strip = () => app.eval(() => {
  const d = globalThis.document;
  const shown = el => !!el && globalThis.getComputedStyle(el).display !== 'none';
  return {
    groups: [...d.querySelectorAll('#titlebar .mini-tools > .toolbar')].map(el => el.id),
    dock: d.getElementById('dock').hidden,
    quick: shown(d.getElementById('title-quick-bar')) ? d.querySelectorAll('#title-quick-bar .qb-btn').length : 0,
    inMore: [...d.querySelectorAll('#titlebar .tool.in-more')].map(el => el.id),
    more: shown(d.querySelector('#titlebar .mini-more')),
    fits: d.getElementById('titlebar').scrollWidth <= d.getElementById('titlebar').clientWidth,
  };
});
/** Narrows the strip, as a narrow window would, or gives it its width back with null. @param {number | null} px */
const narrow = px => app.eval((t, px) => { globalThis.document.getElementById('titlebar').style.width = px ? `${px}px` : ''; }, px);

before(async () => {
  app = await startApp({ name: 'minimal-strip' });
  await app.waitFor('.pane .xterm');
  await skipTour(app);
});

after(async () => { await app?.stop({ failed }); });

step('a new Minimal setup keeps the title bar\'s buttons in the strip, with no dock, and the Quick bar after the workspace', async () => {
  await setInterface({ layout: 'minimal' });
  await until(async () => (await strip()).groups.length > 0, 'the buttons in the strip');
  const now = await strip();
  assert.ok(now.dock, 'no dock');
  assert.ok(now.groups.includes('main-tools'), 'the main group is in the strip');
  assert.ok(now.quick > 0, 'the Quick bar shows its buttons');
  assert.deepEqual(now.inMore, [], 'all fit in a wide window');
  assert.ok(!now.more, 'no More');
  await app.screenshot('01-strip');
});

step('a narrow window sends the last buttons into More, and a wide one brings them back', async () => {
  await narrow(NARROW_PX);
  await until(async () => (await strip()).more, 'More shows');
  const tight = await strip();
  assert.ok(tight.inMore.length > 0, 'some went into More');
  assert.ok(tight.fits, 'what is left fits');
  await app.screenshot('02-narrow');
  await app.click('#titlebar .mini-more');
  await app.waitFor('.context-menu');
  const items = await app.eval(() => [...globalThis.document.querySelectorAll('.context-menu .menu-row')].map(el => el.textContent.trim()));
  assert.equal(items.length, tight.inMore.length, 'More lists each one gone into it');
  await app.screenshot('03-more');
  await app.key('.context-menu', 'Escape');
  assert.ok(await app.eval(() => globalThis.document.activeElement?.classList.contains('mini-more')), 'Escape puts the keyboard back on More');
  // One picked from More comes back into the strip, in place of another, and acts.
  const picked = tight.inMore[0];
  await app.click('#titlebar .mini-more');
  await app.waitFor('.context-menu');
  await app.click('.context-menu .menu-row');
  await until(async () => !(await strip()).inMore.includes(picked), 'the one picked back in the strip');
  assert.ok((await strip()).fits, 'still fits');
  await app.screenshot('04-picked');
  await app.eval(() => globalThis.document.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await narrow(null);
  await until(async () => !(await strip()).more, 'More goes');
  assert.deepEqual((await strip()).inMore, [], 'all came back');
});

step('the Quick bar in the strip can be turned off and on', async () => {
  await setInterface({ minimalQuickBar: false });
  await until(async () => (await strip()).quick === 0, 'the Quick bar goes');
  await setInterface({ minimalQuickBar: true });
  await until(async () => (await strip()).quick > 0, 'the Quick bar comes back');
});

step('the strip\'s right-click moves the buttons into the dock and back', async () => {
  const at = await app.eval(() => {
    const box = globalThis.document.getElementById('titlebar').getBoundingClientRect();
    return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
  });
  const pickFromBar = (sub, label) => app.eval((t, sub, label, at) => {
    const target = globalThis.document.elementFromPoint(at.x, at.y);
    target.dispatchEvent(new globalThis.MouseEvent('contextmenu', { clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }));
    for (const name of [sub, label]) {
      const row = [...globalThis.document.querySelectorAll('.context-menu .menu-row')].find(el => el.querySelector('.menu-label').textContent === name);
      if (!row) throw new Error(`no "${name}" in the strip's menu`);
      row.click();
    }
  }, sub, label, at);
  await pickFromBar(MINIMAL_BUTTONS, IN_DOCK);
  await app.waitFor('#dock:not([hidden])');
  assert.deepEqual((await strip()).groups, [], 'the strip gave them to the dock');
  await pickFromBar(MINIMAL_BUTTONS, IN_STRIP);
  await app.waitFor('#dock:not([hidden])', { gone: true });
  assert.ok((await strip()).groups.includes('main-tools'), 'back in the strip');
});

/** A test that leaves the app's setup as it found it. @param {string} name @param {() => Promise<void>} run */
const keptStep = (name, run) => step(name, () => keepingSetup(app, run));
const quickBarSetting = () => app.eval(async t => (await t.import('store.js')).state.settings.interface.minimalQuickBar);

keptStep('a right-click on a button in the strip pins it to the Quick bar and unpins it', async () => {
  const before = await quickNames(app);
  await rightClick(app, ACTIONS);
  assert.equal(await menuCount(app), 1, 'one menu');
  assert.deepEqual(await menuLabels(app), [PIN, ...TOOLBAR_ROWS]);
  await pick(app, PIN);
  assert.deepEqual(await quickNames(app), [...before, ACTIONS_NAME]);
  await rightClick(app, ACTIONS);
  assert.deepEqual(await menuLabels(app), [UNPIN, ...TOOLBAR_ROWS]);
  await pick(app, UNPIN);
  assert.deepEqual(await quickNames(app), before);
});

keptStep('pinning with the Quick bar hidden shows it again, and unpinning leaves it shown', async () => {
  await setInterface({ minimalQuickBar: false });
  await until(async () => (await quickNames(app)).length === 0, 'the Quick bar goes');
  await rightClick(app, ACTIONS);
  await pick(app, PIN);
  await until(async () => (await quickNames(app)).includes(ACTIONS_NAME), 'the Quick bar shows with the pin');
  assert.equal(await quickBarSetting(), true);
  await rightClick(app, ACTIONS);
  await pick(app, UNPIN);
  assert.equal(await quickBarSetting(), true);
});

keptStep('a button\'s right-click moves the buttons into the dock and back', async () => {
  await rightClick(app, ACTIONS);
  await pickPlace(app, IN_DOCK);
  await app.waitFor('#dock:not([hidden])');
  assert.deepEqual((await strip()).groups, [], 'the strip gave them to the dock');
  await wakeDock(app);
  await rightClick(app, ACTIONS);
  await pickPlace(app, IN_STRIP);
  await app.waitFor('#dock:not([hidden])', { gone: true });
  assert.ok((await strip()).groups.includes('main-tools'), 'back in the strip');
});

keptStep('More\'s right-click has nothing to pin, and a row inside More can be pinned', async () => {
  const before = await quickNames(app);
  await narrow(NARROW_PX);
  await until(async () => (await strip()).more, 'More shows');
  await rightClick(app, '#titlebar .mini-more');
  assert.equal(await menuCount(app), 1, 'one menu');
  assert.deepEqual(await menuLabels(app), TOOLBAR_ROWS);
  await app.key('.context-menu', 'Escape');
  const id = (await strip()).inMore[0];
  await app.click('#titlebar .mini-more');
  await app.waitFor('.context-menu');
  const rows = await menuLabels(app);
  await rightClick(app, '.context-menu .menu-row');
  assert.equal(await menuCount(app), 2, 'its menu over More\'s list');
  assert.deepEqual(await menuLabels(app), [...rows, PIN]);
  await pick(app, PIN);
  assert.equal(await menuCount(app), 0, 'both close');
  await narrow(null);
  await until(async () => !(await strip()).more, 'More goes');
  assert.deepEqual(await quickNames(app), [...before, rows[0]]);
  await rightClick(app, `#${id}`);
  await pick(app, UNPIN);
  assert.deepEqual(await quickNames(app), before);
});

step('Normal gives the buttons back to the title bar', async () => {
  await setInterface({ layout: 'normal' });
  await until(async () => (await strip()).groups.length === 0, 'the strip gave them back');
  const back = await app.eval(() => !!globalThis.document.querySelector('#titlebar .tb-side > .toolbar, .bar-dock .toolbar'));
  assert.ok(back, 'in the title bar\'s own places');
});
