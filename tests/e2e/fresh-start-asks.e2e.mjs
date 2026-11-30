// @ts-check
// Settings, Workspaces, When Termilly starts: picking Fresh asks first, because the next start then drops the saved
// workspaces, their terminals, output and To do lists for good. Cancel leaves the setting as it was; the other
// choices (which drop nothing that can't come back from a setting) don't ask.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/settings/workspaces.js js/settings.js js/dialogs.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** The choice in Settings, and its buttons by value (C#'s SettingValues.RestoreSession). */
const CHOICE = '.seg[data-setting="session.restore"]';
const FRESH = `${CHOICE} [data-value="off"]`;
const LAYOUT = `${CHOICE} [data-value="layout"]`;
const DIALOG = '.dialog';
/** How long a dialog that shouldn't open is given to (ms). */
const SETTLE_MS = 400;

const setting = app => app.eval(async t => (await t.import('store.js')).state.settings.session.restore);
const picked = app => app.eval((t, sel) => t.$(`${sel} button.on`)?.dataset.value ?? null, CHOICE);
/** How many dialogs are on screen. */
const dialogs = app => app.eval((t, sel) => t.$$(sel).filter(d => d.getClientRects().length).length, DIALOG);

test('picking Fresh asks first and names the workspaces; Cancel keeps the setting, the other choices don\'t ask', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'fresh-start-asks' });
    await app.waitFor('.pane .xterm');
    const was = await setting(app);
    assert.notEqual(was, 'off', 'the test starts with workspaces kept');
    const name = await app.eval(async t => { const { state } = await t.import('store.js'); return state.workspaces.find(w => w.id === state.activeId).name; });
    await app.eval(async t => (await t.import('settings.js')).openSettings('workspaces'));
    await app.waitFor(FRESH);

    // Asked, with what goes; Cancel: nothing changed.
    await app.click(FRESH);
    await app.waitFor(`${DIALOG} [data-ok]`);
    assert.match(await app.text(`${DIALOG} .dialog-sub`), /To do/);
    assert.ok((await app.text(`${DIALOG} .dialog-list`)).includes(name), 'the workspaces that go are named');
    assert.equal(await setting(app), was, 'nothing is saved while it asks');
    await app.click(`${DIALOG} [data-cancel]`);
    await app.waitFor(DIALOG, { gone: true });
    assert.equal(await setting(app), was, 'Cancel keeps the setting');
    assert.equal(await picked(app), was, 'and the choice shows it');

    // Layout only drops nothing that is gone for good: no question.
    await app.click(LAYOUT);
    await until(async () => (await setting(app)) === 'layout', 'Layout only saved');
    await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
    assert.equal(await dialogs(app), 0, 'Layout only does not ask');

    // Asked again, and confirmed: saved, and the choice shows it. Picking it once it's on asks nothing.
    await app.click(FRESH);
    await app.waitFor(`${DIALOG} [data-ok]`);
    await app.click(`${DIALOG} [data-ok]`);
    await until(async () => (await setting(app)) === 'off', 'Fresh saved once confirmed');
    await until(async () => (await picked(app)) === 'off', 'the choice shows Fresh');
    await app.click(FRESH);
    await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
    assert.equal(await dialogs(app), 0, 'already on: nothing to ask');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
