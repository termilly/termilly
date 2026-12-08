// @ts-check
// The Quick bar's theme picker (research/mockups/theme-picker A): + adds it; its button opens the themes by it, a click
// on one puts it on and the list stays, Up and Down step through it, Enter closes it, Back to puts back the theme it opened on, and a
// click elsewhere, its button again or its close button closes it. Its Background tab has Settings' background options; Undo changes puts them back.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/themepicker.js js/themepickerthemes.js js/themepickerbg.js js/themelist.js js/themepreview.js js/quickbar.js
// js/settings/bound.js js/settings/appearancebackground.js css/themepicker.css
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';

const PICKER = '.theme-picker';
const theme = app => app.eval(async t => (await t.import('store.js')).state.settings.interface.theme);
const open = app => app.eval((t, s) => !t.$(s).hidden, PICKER);
/** A press and a click, as the mouse makes them. */
const clickOn = (app, selector) => app.eval((t, s) => {
  const el = t.$(s);
  el.dispatchEvent(new globalThis.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  el.click();
}, selector);
/** The Quick bar's button, its name in its title or, once hovered, its tooltip. */
const THEMES_BUTTON = '#quick-bar [data-quick]:is([title="Themes"], [data-tip="Themes"])';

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
    await clickOn(app, THEMES_BUTTON);
    await until(() => open(app), 'the picker open');
    assert.ok(await app.eval(t => t.$$('.theme-picker [data-theme-id] .tc-win').length > 10), 'each theme with its small window');

    await clickOn(app, '.theme-picker [data-theme-id="midnight"]');
    await until(async () => (await theme(app)) === 'midnight', 'Midnight on');
    await clickOn(app, '.theme-picker [data-theme-id="paper"]');
    await until(async () => (await theme(app)) === 'paper', 'Paper on');
    assert.ok(await open(app), 'a click in it leaves it open');

    await app.eval(t => t.$('.theme-picker .thp-back').click());
    await until(async () => (await theme(app)) === started, 'back to the theme it opened on');
    assert.ok(await app.eval(t => t.$('.theme-picker .thp-back').hidden), 'Back to gone once back');

    // Down and Up put on the next theme in the list and the one before it.
    // The row marked on, not the setting: System shows as Dark or Light. The keys go where the keyboard is.
    const ids = await app.eval(t => [...t.$$('.theme-picker [data-theme-id]')].map(r => r.dataset.themeId));
    const marked = () => app.eval(t => t.$('.theme-picker .thp-row.on')?.dataset.themeId);
    const focused = () => app.eval(() => globalThis.document.activeElement?.closest('.theme-picker .thp-row.on') != null);
    const press = key => app.eval((_t, k) => globalThis.document.activeElement.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })), key);
    await app.eval(t => t.$('.theme-picker [data-thp-tab="background"]').click());
    await app.eval(t => t.$('.theme-picker [data-thp-tab="theme"]').click());
    assert.ok(await focused(), 'shown, the theme on has the keyboard');
    const first = await marked();
    const at = ids.indexOf(first);
    const [away, back] = at === ids.length - 1 ? ['ArrowUp', 'ArrowDown'] : ['ArrowDown', 'ArrowUp'];
    await press(away);
    await until(async () => (await marked()) === ids[at === ids.length - 1 ? at - 1 : at + 1], 'a key puts on the theme beside it');
    assert.ok(await focused(), 'the keyboard follows it');
    await press(back);
    await until(async () => (await marked()) === first, 'the other key puts it back');
    assert.ok(await focused(), 'and stays on it');

    // Enter keeps the theme the keys put on, closes the picker and gives the terminal the keyboard; so it does from the
    // search box, but not while the theme on is searched out.
    const beside = ids[at === ids.length - 1 ? at - 1 : at + 1];
    await press(away);
    await until(async () => (await marked()) === beside, 'a theme put on by key');
    await press('Enter');
    assert.equal(await open(app), false, 'closed by Enter');
    assert.equal(await theme(app), beside, 'the theme stays on');
    assert.ok(await app.eval(() => globalThis.document.activeElement?.closest('.pane') != null), 'the terminal has the keyboard');
    await clickOn(app, THEMES_BUTTON);
    const search = text => app.eval((t, v) => {
      const box = t.$('.theme-picker .thp-search');
      box.focus();
      box.value = v;
      box.dispatchEvent(new globalThis.Event('input', { bubbles: true }));
    }, text);
    await search('no such theme');
    await press('Enter');
    assert.ok(await open(app), 'Enter with the theme on searched out leaves it open');
    await search('');
    await press(back);
    await until(async () => (await marked()) === first, 'a key in the search box puts a theme on');
    await press('Enter');
    assert.equal(await open(app), false, 'closed by Enter in the search box');
    await clickOn(app, THEMES_BUTTON);
    await app.eval(async (t, s) => (await t.import('preferences.js')).updateSettings('interface', { theme: s }), started);
    await press('Enter');
    assert.equal(await theme(app), started, 'Enter on the theme on leaves the setting, System too');
    await clickOn(app, THEMES_BUTTON);
    await app.eval(async (t, s) => (await t.import('preferences.js')).updateSettings('interface', { theme: s }), started);

    // Background: Settings' options, one line each; a change shows at once, Undo changes puts back what it opened on.
    await app.eval(t => t.$('.theme-picker [data-thp-tab="background"]').click());
    const names = await app.eval(t => [...t.$$('.theme-picker .thp-opt-name')].map(n => n.textContent));
    for (const name of ['Theme gradient', 'Opacity', 'Solid terminals', 'Picture', 'Fit', 'Dim', 'Blur', 'Show behind']) assert.ok(names.includes(name), name);
    assert.ok(await app.eval(t => t.$('.theme-picker .thp-undo').hidden), 'nothing to undo yet');
    const solid = () => app.eval(async t => (await t.import('store.js')).state.settings.background.solidTerminals);
    const before = await solid();
    await app.eval(t => t.$('.theme-picker .switch[data-setting="background.solidTerminals"]').click());
    await until(async () => (await solid()) === !before, 'Solid terminals switched');
    assert.equal(await app.eval(t => t.$('.theme-picker .thp-undo').hidden), false, 'Undo changes offered');
    await app.eval(t => t.$('.theme-picker .thp-undo').click());
    await until(async () => (await solid()) === before, 'undone');
    assert.ok(await app.eval(t => t.$('.theme-picker .thp-undo').hidden), 'nothing left to undo');

    await app.eval(t => t.$('.theme-picker .thp-close').click());
    assert.equal(await open(app), false, 'closed by its close button');

    await clickOn(app, THEMES_BUTTON);
    assert.ok(await open(app), 'open again');
    await clickOn(app, '.pane .xterm');
    assert.equal(await open(app), false, 'closed by a click elsewhere');

    await clickOn(app, THEMES_BUTTON);
    await clickOn(app, '.theme-picker [data-thp-tab="theme"]');
    await clickOn(app, '.theme-picker [data-theme-id="midnight"]');
    await until(async () => (await theme(app)) === 'midnight', 'Midnight on again');
    await clickOn(app, THEMES_BUTTON);
    assert.equal(await open(app), false, 'closed by its button, also after a theme was put on');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
