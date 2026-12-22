// @ts-check
// The Quick bar's Usage window (research/mockups/usage-meter-window A): + adds its button, the button opens it on
// Limits, a click elsewhere leaves it open, its topics show this computer's figures, and its button closes it.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/usagewindow.js js/usageparts.js js/usagelimits.js js/usagecost.js js/usageagents.js js/usagecomputers.js
// js/usageterminals.js js/usagewarnings.js js/usagesamples.js js/usagereport.js js/anchored.js js/quickbar.js css/usage.css
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';

const WINDOW = '.usage-window';
const BUTTON = '#quick-bar [data-quick]:has(.us-icon)';
const open = app => app.eval((t, s) => !t.$(s).hidden, WINDOW);
const click = (app, selector) => app.eval((t, s) => t.$(s).click(), selector);
const shown = app => app.eval(t => t.$('.us-shown').textContent);

test('the Usage window opens by its button, stays open and shows this computer', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'usage-window' });
    await app.waitFor('.pane .xterm');
    await skipTour(app);
    await app.eval(async t => (await t.import('quickbar.js')).addToQuickBar({ kind: 'usage' }));
    await click(app, BUTTON);
    await until(() => open(app), 'the window open');
    assert.match(await shown(app), /Limits, by account/);

    await app.eval(t => t.$('.pane .xterm').dispatchEvent(new globalThis.MouseEvent('mousedown', { bubbles: true })));
    assert.ok(await open(app), 'a click elsewhere leaves it open');

    await click(app, '[data-us-topic="computer"]');
    await until(async () => /\d+%/.test(await shown(app)), 'the computer’s CPU');
    await click(app, '[data-us-topic="terminals"]');
    await until(async () => /Memory of each terminal/.test(await shown(app)), 'the terminals');

    await click(app, BUTTON);
    assert.equal(await open(app), false, 'its button closes it');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
