// The app's zoom as - and + around its percentage: at the end of the window's status bar and in Settings › Appearance ›
// Text. Each click goes a step, the percentage's click goes back to 100%, and there is no slider. Settings' list
// scrolls in a window made short by a big zoom.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/zoomsteps.js js/zoomrules.js js/windowbar.js js/settings/appearancetext.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const BAR = '#window-statusbar';
const SETTINGS = '#settings-layer';
const OUT = '.zoom-out';
const VALUE = '.zoom-value';
const IN = '.zoom-in';
const DESIGNED = 100;
const STEP = 10;
const BIGGEST = 200;
/** Under this width Settings is its narrow self: icons only, no title or search box (css/settings.css). */
const NARROW = 720;
/** The least a search box is high when nothing squeezes it. */
const SEARCH_BOX_HEIGHT = 24;

let app;
let failed = false;
/** The window's width in the page's pixels at 100%, as it starts: what a zoom divides. */
let widthAtDesigned = 0;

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

/** The zoom the settings hold. */
const zoom = () => app.eval(async t => (await t.import('store.js')).state.settings.interface.zoom);

/** The percentage a place shows. @param {string} place */
const shown = place => app.eval((t, s) => t.$(s).textContent, `${place} ${VALUE}`);

/** Clicks one of a place's zoom buttons. @param {string} place @param {string} button */
const click = (place, button) => app.eval((t, s) => t.$(s).click(), `${place} ${button}`);

before(async () => {
  app = await startApp({ name: 'zoom-steps' });
  await app.waitFor('.pane .xterm');
});

after(async () => { await app?.stop({ failed }); });

step('the window’s bar ends with -, the percentage and +, inside the bar, and no slider', async () => {
  await app.waitFor(`${BAR} ${VALUE}`);
  assert.equal(await shown(BAR), `${DESIGNED}%`);
  widthAtDesigned = await app.eval(() => globalThis.innerWidth);
  const place = await app.eval((t, s) => {
    const box = (/** @type {string} */ q) => t.$(`${s.bar} ${q}`).getBoundingClientRect();
    const bar = t.$(s.bar).getBoundingClientRect();
    return {
      last: t.$(s.bar).lastElementChild.contains(t.$(`${s.bar} ${s.plus}`)),
      inside: [s.minus, s.value, s.plus].every(q => box(q).top >= bar.top && box(q).bottom <= bar.bottom && box(q).right <= bar.right && box(q).width > 0),
      inOrder: box(s.minus).right <= box(s.value).left && box(s.value).right <= box(s.plus).left,
      sliders: t.$$('input[type="range"].zoom-slider, #window-statusbar input[type="range"]').length,
    };
  }, { bar: BAR, minus: OUT, value: VALUE, plus: IN });
  assert.deepEqual(place, { last: true, inside: true, inOrder: true, sliders: 0 });
  await app.screenshot('bar-zoom');
});

step('+ and - on the bar go a step each', async () => {
  await click(BAR, IN);
  await click(BAR, IN);
  assert.equal(await zoom(), DESIGNED + 2 * STEP);
  await until(async () => (await shown(BAR)) === `${DESIGNED + 2 * STEP}%`, 'the bar drawn with the new zoom');
  await click(BAR, OUT);
  assert.equal(await zoom(), DESIGNED + STEP);
  await until(async () => (await shown(BAR)) === `${DESIGNED + STEP}%`, 'the bar a step back');
});

step('Settings › Appearance › Text has a Zoom row with the same buttons and no slider, and each follows the other', async () => {
  await app.eval(async t => {
    const store = await t.import('store.js');
    const { SECTION } = await t.import('settings/page.js');
    store.emit(store.EVENTS.openSettings, SECTION.appearanceText);
  });
  await app.waitFor(`${SETTINGS} ${VALUE}`);
  assert.equal(await shown(SETTINGS), `${DESIGNED + STEP}%`);
  const row = await app.eval((t, s) => {
    const el = t.$(s).closest('.set-row');
    return { name: el.querySelector('.set-name').textContent, sliders: el.querySelectorAll('input[type="range"]').length };
  }, `${SETTINGS} ${VALUE}`);
  assert.match(row.name, /^Zoom/);
  assert.equal(row.sliders, 0);
  await click(SETTINGS, OUT);
  await click(SETTINGS, OUT);
  assert.equal(await zoom(), DESIGNED - STEP);
  await until(async () => (await shown(BAR)) === `${DESIGNED - STEP}%`, 'the bar following Settings');
  assert.equal(await shown(SETTINGS), `${DESIGNED - STEP}%`);
  await click(BAR, IN);
  await until(async () => (await shown(SETTINGS)) === `${DESIGNED}%`, 'Settings following the bar');
  await app.screenshot('settings-zoom');
});

step('at a big zoom Settings’ list starts with its title and the search box, whole, and scrolls to its last row', async () => {
  // The biggest zoom that leaves the window wider than Settings' narrow layout, which has neither.
  const width = widthAtDesigned;
  const big = Math.min(BIGGEST, Math.floor(width / (NARROW + STEP) * 100 / STEP) * STEP);
  await app.eval(async (t, percent) => (await t.import('zoomsteps.js')).setZoom(percent), big);
  assert.equal(await zoom(), big);
  const list = await until(() => app.eval((t, wide) => {
    const nav = t.$('#set-nav');
    const box = (/** @type {Element} */ e) => e.getBoundingClientRect();
    // Once the host zoomed, and the list is longer than its room.
    if (Math.abs(globalThis.innerWidth - wide) > 2 || nav.scrollHeight <= nav.clientHeight) return null;
    nav.scrollTop = 0;
    const head = t.$('#set-nav .set-nav-head'), search = t.$('#set-search'), rows = Array.from(t.$$('#set-nav .set-nav-item'));
    const start = { headInside: box(head).top >= box(nav).top && box(head).height > 0, search: Math.round(box(search).height), row: Math.round(box(rows[0]).height) };
    nav.scrollTop = nav.scrollHeight;
    const last = rows[rows.length - 1];
    return { ...start, lastInside: box(last).bottom <= box(nav).bottom + 1, lastRow: Math.round(box(last).height) };
  }, width * 100 / big), 'the zoom applied and a list longer than its room');
  assert.equal(list.headInside, true);
  assert.equal(list.lastInside, true);
  assert.equal(list.lastRow, list.row);
  assert.ok(list.search >= SEARCH_BOX_HEIGHT, `the search box is ${list.search}px high`);
  await app.screenshot('settings-big-zoom');
});

step('a click on the percentage goes back to 100%', async () => {
  await click(BAR, VALUE);
  assert.equal(await zoom(), DESIGNED);
  await until(async () => (await shown(BAR)) === `${DESIGNED}%`, 'the bar at 100%');
  assert.equal(await shown(SETTINGS), `${DESIGNED}%`);
});
