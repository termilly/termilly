// Settings › Appearance › Layout › Gaps between panels: off, Normal's sidebar and terminals meet on a 1px line with
// square corners, as Minimal's do; on again, they are as they were.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/panelgaps.js js/panelrules.js css/joined.css css/minimal.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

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

/** Switches the gaps the way Settings does. @param {boolean} on */
const gaps = on => app.eval(async (t, panelGaps) => {
  const prefs = await t.import('preferences.js');
  prefs.updateSettings('interface', { panelGaps });
}, on);

/** How the sidebar and the first terminal are framed, and the room between the sidebar and the terminals' area. */
const look = () => app.eval(t => {
  const style = (/** @type {string} */ s) => /** @type {Window} */ (t.$(s).ownerDocument.defaultView).getComputedStyle(t.$(s));
  const box = (/** @type {string} */ s) => t.$(s).getBoundingClientRect();
  return {
    paneRadius: style('.pane').borderTopLeftRadius, paneBorder: style('.pane').borderTopWidth,
    sidebarRadius: style('#sidebar').borderTopLeftRadius,
    between: Math.round(box('#workspace').left - box('#sidebar').right), sidebarLeft: Math.round(box('#sidebar').left),
    // The room between the sidebar's title bar and the sidebar's own right edge.
    headShort: Math.round(box('#sidebar').right - box('.side-head').right - parseFloat(style('#sidebar').borderRightWidth)),
  };
});

before(async () => {
  app = await startApp({ name: 'panel-gaps' });
  await app.waitFor('.pane .xterm');
});

after(async () => { await app?.stop({ failed }); });

step('off, the sidebar and the terminal meet on a line, square; on, they are as before', async () => {
  const before = await look();
  assert.notEqual(before.paneRadius, '0px');
  await gaps(false);
  await until(async () => (await look()).paneRadius === '0px', 'square terminals');
  assert.deepEqual(await look(), { paneRadius: '0px', paneBorder: '0px', sidebarRadius: '0px', between: 1, sidebarLeft: 0, headShort: 0 });
  // The terminal in use: a 1px accent edge on its left, as a docked panel's.
  const edge = await app.eval(t => /** @type {Window} */ (t.$('.pane.focused').ownerDocument.defaultView).getComputedStyle(t.$('.pane.focused'), '::after').boxShadow);
  assert.match(edge, /\b1px 0px 0px 0px inset$|^inset 1px 0px 0px 0px\b|\) 1px 0px 0px 0px inset/);
  await app.screenshot('joined');
  await gaps(true);
  await until(async () => (await look()).between === before.between, 'the gap back');
  assert.deepEqual(await look(), before);
});
