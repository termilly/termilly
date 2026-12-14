// The app's zoom as a slider with its percentage: at the end of the window's status bar and in Settings › Appearance ›
// Text. The percentage follows the slider as it moves, the zoom is set once it's let go, and the percentage's click
// goes back to 100%.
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

/** Moves a slider as a drag does (input), and optionally lets it go (change). @param {string} slider @param {number} percent @param {boolean} letGo */
const move = (slider, percent, letGo) => app.eval((t, s) => {
  const range = t.$(s.slider);
  range.value = String(s.percent);
  range.dispatchEvent(new Event('input', { bubbles: true }));
  if (s.letGo) range.dispatchEvent(new Event('change', { bubbles: true }));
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

step('the percentage follows the slider while it moves, and the zoom waits until it is let go', async () => {
  await move(BAR_SLIDER, BIGGER, false);
  assert.deepEqual(await shown(BAR_SLIDER, BAR_VALUE), { slider: BIGGER, text: `${BIGGER}%` });
  assert.equal(await zoom(), DESIGNED);
  await move(BAR_SLIDER, BIGGER, true);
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
  await move(SETTINGS_SLIDER, SMALLER, true);
  assert.equal(await zoom(), SMALLER);
  await until(async () => (await shown(BAR_SLIDER, BAR_VALUE)).text === `${SMALLER}%`, 'the bar following Settings');
  assert.deepEqual(await shown(SETTINGS_SLIDER, SETTINGS_VALUE), { slider: SMALLER, text: `${SMALLER}%` });
  await app.screenshot('settings-zoom');
});

step('a click on the percentage goes back to 100%', async () => {
  await app.eval((t, s) => t.$(s).click(), BAR_VALUE);
  assert.equal(await zoom(), DESIGNED);
  await until(async () => (await shown(BAR_SLIDER, BAR_VALUE)).text === `${DESIGNED}%`, 'the bar at 100%');
  assert.deepEqual(await shown(SETTINGS_SLIDER, SETTINGS_VALUE), { slider: DESIGNED, text: `${DESIGNED}%` });
});
