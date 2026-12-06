// @ts-check
// The Quick bar's theme picker (research/mockups/theme-picker A): + adds it; its button opens the themes by it, a click
// on one puts it on and the list stays, a click elsewhere leaves it open, Back to puts back the theme it opened on,
// and only its close button closes it.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/themepicker.js js/themelist.js js/themepreview.js js/quickbar.js css/themepicker.css
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';

const PICKER = '.theme-picker';
const theme = app => app.eval(async t => (await t.import('store.js')).state.settings.interface.theme);
const open = app => app.eval((t, s) => !t.$(s).hidden, PICKER);

test('the theme picker stays open while themes are tried, and Back to puts back the first', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'theme-picker' });
    await app.waitFor('.pane .xterm');
    await skipTour(app);
    await app.eval(async t => {
      const { state, QUICK_KIND } = await t.import('store.js');
      const { renderQuickBar } = await t.import('quickbar.js');
      state.quickBar.push({ kind: QUICK_KIND.theme });
      renderQuickBar();
    });
    const started = await theme(app);
    await app.eval(t => [...t.$$('#quick-bar [data-quick]')].find(b => (b.dataset.tip || b.title) === 'Themes').click());
    await until(() => open(app), 'the picker open');
    assert.ok(await app.eval(t => t.$$('.theme-picker [data-theme-id] .tc-win').length > 10), 'each theme with its small window');

    await app.eval(t => t.$('.theme-picker [data-theme-id="midnight"]').click());
    await until(async () => (await theme(app)) === 'midnight', 'Midnight on');
    await app.eval(t => t.$('.theme-picker [data-theme-id="paper"]').click());
    await until(async () => (await theme(app)) === 'paper', 'Paper on');
    await app.eval(t => t.$('.pane .xterm').dispatchEvent(new globalThis.MouseEvent('mousedown', { bubbles: true })));
    await app.eval(t => t.$('.pane .xterm').click());
    assert.ok(await open(app), 'a click elsewhere leaves it open');

    await app.eval(t => t.$('.theme-picker .thp-back').click());
    await until(async () => (await theme(app)) === started, 'back to the theme it opened on');
    assert.ok(await app.eval(t => t.$('.theme-picker .thp-back').hidden), 'Back to gone once back');

    await app.eval(t => t.$('.theme-picker .thp-close').click());
    assert.equal(await open(app), false, 'closed by its close button');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
