// The permission dialog (js/compactpreview.js, js/askhtml.js), on a Claude Code prompt read off a screen: the warning
// comes first and makes No the lit choice, the command shows whole again, the Command / Steps switch reads it out as
// steps and is the setting Settings shows, and a choice's key picks it. Screenshots light and dark for the look check.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/compactpreview.js js/askhtml.js js/askprompt.js js/asksteps.js css/askdialog.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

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

const DASHES = '╌'.repeat(80);
/** Claude Code's prompt as an 80-column terminal draws it, its command broken where the screen ran out. */
const SCREEN = [
  '─'.repeat(80), ' Bash command', ' Copy the build to the server and run it', DASHES,
  'scp -q build/app.tar.gz optiplex:/tmp/app.tar.gz && ssh optiplex \'cd /tmp && tar',
  "xzf app.tar.gz && rm -rf /tmp/old'", DASHES,
  "Claude Code can't be sure it read this command the way the shell will, so it",
  "can't rule out a dangerous removal.",
  ' ⚠ Claude Code will automatically block this request in 1:13, to avoid holding', ' up an unattended session', '',
  ' Do you want to proceed?', ' ❯ 1. Yes', "   2. Yes, and don't ask again for scp commands in /work", '   3. No, and tell Claude what to do differently (esc)',
];
const COMMAND = "scp -q build/app.tar.gz optiplex:/tmp/app.tar.gz && ssh optiplex 'cd /tmp && tar xzf app.tar.gz && rm -rf /tmp/old'";

/** Opens the dialog on the screen above; the choice picked lands in globalThis.__picked. */
const open = () => app.eval(async (t, screen) => {
  const { readMenu } = await t.import('compactcard.js');
  const { showPreview } = await t.import('compactpreview.js');
  globalThis.__picked = null;
  showPreview(readMenu(screen), 'Claude', key => { globalThis.__picked = key; });
}, SCREEN);

/** Lights the theme. @param {string} theme */
const theme = name => app.eval(async (t, name) => {
  const { GROUPS } = await t.import('store.js');
  (await t.import('preferences.js')).updateSettings(GROUPS.interface, { theme: name });
}, name);

before(async () => {
  app = await startApp({ name: 'permission-dialog' });
  await app.waitFor('.xterm');
  await app.eval(async t => (await t.import('preferences.js')).updateSettings('agents', { askView: 'command' }));
});
after(async () => { await app?.stop({ failed }); });

step('the warning comes first, the command whole again, and No is the lit choice', async () => {
  await open();
  await app.waitFor('.cv-preview .ask-warning');
  assert.match(await app.text('.cv-preview .ask-warning p'), /^Claude Code can't be sure it read this command/);
  assert.equal(await app.text('.cv-preview .ask-warning h3'), 'Read this command before you allow it');
  assert.equal(await app.text('.cv-preview [data-shows="command"] .cv-preview-text'), COMMAND);
  assert.equal(await app.eval(t => t.$('.cv-preview .ask-choices .primary').dataset.choice), '3');
  assert.equal(await app.eval(t => t.$('.cv-preview :focus')?.dataset.choice), '3', 'Enter picks No');
  assert.match(await app.text('.cv-preview [data-left]'), /^1:1\d$/);
  await theme('light');
  await app.screenshot('permission-command-light');
  await theme('dark');
  await app.screenshot('permission-command-dark');
});

step('Steps reads the command out, and is the setting', async () => {
  await app.click('.cv-preview [data-view="steps"]');
  await until(() => app.eval(t => !t.$('.cv-preview [data-shows="steps"]').hidden), 'the steps show');
  const says = await app.eval(t => t.$$('.cv-preview [data-shows="steps"] > .ask-steps > li > div > .ask-says').map(s => s.textContent.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(says, ['Copies build/app.tar.gz to optiplex as /tmp/app.tar.gz', 'On optiplex runs']);
  assert.deepEqual(await app.eval(t => t.$$('.cv-preview .ask-steps .ask-steps .ask-says').map(s => s.textContent.trim())),
    ['Goes to /tmp', 'Runs tar xzf app.tar.gz', 'Deletes /tmp/old']);
  assert.equal(await app.eval(async t => (await t.import('store.js')).state.settings.agents.askView), 'steps');
  await app.screenshot('permission-steps-dark');
  await theme('light');
  await app.screenshot('permission-steps-light');
});

step("a choice's key picks it and closes the dialog", async () => {
  await app.key('.cv-preview', '2');
  await app.waitFor('.cv-preview', { gone: true });
  assert.equal(await app.eval(() => globalThis.__picked), '2');
});

step('opened again, it shows the steps, as the setting says', async () => {
  await open();
  await app.waitFor('.cv-preview .ask-steps');
  assert.equal(await app.eval(t => t.$('.cv-preview [data-shows="command"]').hidden), true);
  await app.click('.cv-preview [data-cancel]');
  await app.waitFor('.cv-preview', { gone: true });
  assert.equal(await app.eval(() => globalThis.__picked), null, 'Close picks nothing');
});
