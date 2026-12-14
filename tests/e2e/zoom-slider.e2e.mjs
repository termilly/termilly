// The app's zoom as a slider with its percentage: at the end of the window's status bar and in Settings › Appearance ›
// Text. The zoom follows the slider as it is dragged, wherever the page's scaling puts it meanwhile, and the
// percentage's click goes back to 100%. Settings' list scrolls in a window made short by a big zoom.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/zoomslider.js js/zoomrules.js js/windowbar.js js/settings/appearancetext.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const BAR_SLIDER = '#window-statusbar .zoom-slider';
const BAR_VALUE = '#window-statusbar .zoom-value';
const SETTINGS_SLIDER = '#settings-layer .zoom-slider';
const SETTINGS_VALUE = '#settings-layer .zoom-value';
const DESIGNED = 100;
const BIGGER = 130;
const SMALLER = 80;
const BIGGEST = 200;
/** Under this width Settings is its narrow self: icons only, no title or search box (css/settings.css). */
const NARROW = 720;
const STEP = 10;
/** The least a search box is high when nothing squeezes it. */
const SEARCH_BOX_HEIGHT = 24;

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

/** The zoom the settings hold. */
const zoom = () => app.eval(async t => (await t.import('store.js')).state.settings.interface.zoom);

/** What a slider and its percentage show. @param {string} slider @param {string} value */
const shown = (slider, value) => app.eval((t, s) => ({ slider: Number(t.$(s.slider).value), text: t.$(s.value).textContent }), { slider, value });

/**
 * Drags a slider to a zoom: the pointer goes down on the track and moves to where that zoom is on it, as the track
 * was then, and is let go if asked.
 * @param {string} slider @param {number} percent @param {boolean} letGo
 */
const drag = (slider, percent, letGo) => app.eval((t, s) => {
  const range = t.$(s.slider);
  const box = range.getBoundingClientRect();
  const at = (/** @type {number} */ zoom) => box.left + ((zoom - Number(range.min)) / (Number(range.max) - Number(range.min))) * box.width;
  const pointer = (/** @type {string} */ type, /** @type {number} */ x, /** @type {Element} */ on) => on.dispatchEvent(new globalThis.PointerEvent(type, { clientX: x, clientY: box.top, pointerId: 1, button: 0, bubbles: true, cancelable: true }));
  // Where the zoom is now, then to the new one: in the window's width, which the first step's scaling keeps.
  const from = at(Number(range.value)) / globalThis.innerWidth;
  const to = at(s.percent) / globalThis.innerWidth;
  try { pointer('pointerdown', from * globalThis.innerWidth, range); } catch { /* no real pointer to capture */ }
  pointer('pointermove', to * globalThis.innerWidth, globalThis.document.documentElement);
  if (s.letGo) pointer('pointerup', to * globalThis.innerWidth, globalThis.document.documentElement);
}, { slider, percent, letGo });

before(async () => {
  app = await startApp({ name: 'zoom-slider' });
  await app.waitFor('.pane .xterm');
});

after(async () => { await app?.stop({ failed }); });

step('the window’s bar ends with the zoom: the slider, then its percentage, both inside the bar', async () => {
  await app.waitFor(BAR_SLIDER);
  assert.deepEqual(await shown(BAR_SLIDER, BAR_VALUE), { slider: DESIGNED, text: `${DESIGNED}%` });
  const place = await app.eval((t, s) => {
    const box = (/** @type {string} */ q) => t.$(q).getBoundingClientRect();
    const bar = box('#window-statusbar');
    return {
      last: t.$('#window-statusbar').lastElementChild.contains(t.$(s.value)),
      inside: [s.slider, s.value].every(q => box(q).top >= bar.top && box(q).bottom <= bar.bottom && box(q).right <= bar.right),
      sliderFirst: box(s.slider).right <= box(s.value).left,
    };
  }, { slider: BAR_SLIDER, value: BAR_VALUE });
  assert.deepEqual(place, { last: true, inside: true, sliderFirst: true });
  await app.screenshot('bar-zoom');
});

step('the zoom and the percentage follow the slider while it is dragged, before it is let go', async () => {
  await drag(BAR_SLIDER, BIGGER, false);
  assert.equal(await zoom(), BIGGER);
  assert.deepEqual(await shown(BAR_SLIDER, BAR_VALUE), { slider: BIGGER, text: `${BIGGER}%` });
  await app.eval(t => t.$('html').dispatchEvent(new globalThis.PointerEvent('pointerup', { pointerId: 1, bubbles: true })));
  assert.equal(await zoom(), BIGGER);
  await until(async () => (await shown(BAR_SLIDER, BAR_VALUE)).text === `${BIGGER}%`, 'the bar drawn with the new zoom');
});

step('Settings › Appearance › Text has the same slider, and each follows the other', async () => {
  await app.eval(async t => {
    const store = await t.import('store.js');
    const { SECTION } = await t.import('settings/page.js');
    store.emit(store.EVENTS.openSettings, SECTION.appearanceText);
  });
  await app.waitFor(SETTINGS_SLIDER);
  assert.deepEqual(await shown(SETTINGS_SLIDER, SETTINGS_VALUE), { slider: BIGGER, text: `${BIGGER}%` });
  const row = await app.eval((t, s) => t.$(s).closest('.set-row').querySelector('.set-name').textContent, SETTINGS_SLIDER);
  assert.match(row, /^Zoom/);
  await drag(SETTINGS_SLIDER, SMALLER, true);
  assert.equal(await zoom(), SMALLER);
  await until(async () => (await shown(BAR_SLIDER, BAR_VALUE)).text === `${SMALLER}%`, 'the bar following Settings');
  assert.deepEqual(await shown(SETTINGS_SLIDER, SETTINGS_VALUE), { slider: SMALLER, text: `${SMALLER}%` });
  await app.screenshot('settings-zoom');
});

step('at a big zoom Settings’ list starts with its title and the search box, whole, and scrolls to its last row', async () => {
  // The biggest zoom that leaves the window wider than Settings' narrow layout, which has neither.
  const width = await app.eval(async t => globalThis.innerWidth * (await t.import('store.js')).state.settings.interface.zoom / 100);
  const big = Math.min(BIGGEST, Math.floor(width / (NARROW + STEP) * 100 / STEP) * STEP);
  await app.eval(async (t, percent) => (await t.import('zoomslider.js')).setZoom(percent), big);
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
  await app.eval((t, s) => t.$(s).click(), BAR_VALUE);
  assert.equal(await zoom(), DESIGNED);
  await until(async () => (await shown(BAR_SLIDER, BAR_VALUE)).text === `${DESIGNED}%`, 'the bar at 100%');
  assert.deepEqual(await shown(SETTINGS_SLIDER, SETTINGS_VALUE), { slider: DESIGNED, text: `${DESIGNED}%` });
});
