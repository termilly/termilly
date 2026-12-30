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
    // The room right of a row in the list: a Full row highlight reaches 6px past it, to the sidebar's edge (sidebarmark.css).
    rowRoom: Math.round(box('#sidebar').right - box('.side-spaces > :is(.ws-item, .mc-list)').right - parseFloat(style('#sidebar').borderRightWidth)),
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
  assert.equal(before.rowRoom, 6);
  await gaps(false);
  await until(async () => (await look()).paneRadius === '0px', 'square terminals');
  assert.deepEqual(await look(), { paneRadius: '0px', paneBorder: '0px', sidebarRadius: '0px', between: 1, sidebarLeft: 0, headShort: 0, rowRoom: 6 });
  // The sidebar divider supplies the left edge in both styles.
  const frame = () => app.eval(t => {
    const pane = t.$('.pane.focused');
    const win = /** @type {Window} */ (pane.ownerDocument.defaultView);
    const edge = win.getComputedStyle(pane.parentElement, '::before').backgroundColor;
    const border = win.getComputedStyle(pane, '::after');
    return { edge, sides: [border.borderTopColor, border.borderRightColor, border.borderBottomColor] };
  });
  const clear = 'rgba(0, 0, 0, 0)';
  const { edge, sides } = await frame();
  assert.notEqual(edge, clear);
  assert.deepEqual(sides, [clear, clear, clear]);
  await app.eval(async t => {
    const prefs = await t.import('preferences.js');
    prefs.updateSettings('interface', { fullPaneOutline: true });
  });
  await until(async () => (await frame()).sides[0] === edge, 'full pane outline');
  assert.deepEqual(await frame(), { edge, sides: [edge, edge, edge] });
  await app.screenshot('joined');
  await gaps(true);
  await until(async () => (await look()).between === before.between, 'the gap back');
  assert.deepEqual(await look(), before);
});

step('off, a divider between terminals lights up on its own line, not beside it', async () => {
  await app.eval(async t => {
    const { newTab } = await t.import('panes.js');
    newTab({ dir: 'column' });
    newTab({ dir: 'row' });
  });
  /** Where each divider's highlight is drawn in it: its offset and thickness across the divider. */
  const marks = () => app.eval(t => Object.fromEntries(['row', 'column'].map(dir => {
    const divider = t.$(`.split.${dir} > .divider`);
    const mark = /** @type {Window} */ (divider.ownerDocument.defaultView).getComputedStyle(divider, '::after');
    return [dir, dir === 'row' ? [mark.left, mark.width, mark.borderTopLeftRadius] : [mark.top, mark.height, mark.borderTopLeftRadius]];
  })));
  await app.waitFor('.split.row > .divider');
  const wide = { row: ['2px', '2px', '2px'], column: ['2px', '2px', '2px'] };
  assert.deepEqual(await marks(), wide, 'with gaps, in the middle of the gap as before');
  await gaps(false);
  await until(async () => (await look()).paneRadius === '0px', 'square terminals');
  assert.deepEqual(await marks(), { row: ['0px', '1px', '0px'], column: ['0px', '1px', '0px'] });
  await gaps(true);
  await until(async () => (await look()).paneRadius !== '0px', 'the gaps back');
  assert.deepEqual(await marks(), wide);
});
