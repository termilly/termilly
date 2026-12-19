// The permission dialog (js/compactpreview.js, js/askhtml.js), on Claude Code prompts read off a screen: the warning
// comes first and makes No the lit and focused choice, the command shows as drawn, the Command / Steps switch reads it
// out as steps and is the setting Settings shows, a command the terminal broke isn't read out, a choice's key picks it,
// and Enter without a warning never answers. Screenshots light and dark for the look check.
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
const RULE = '─'.repeat(80);
const WARNING = [
  "Claude Code can't be sure it read this command the way the shell will, so it", "can't rule out a dangerous removal.",
  ' ⚠ Claude Code will automatically block this request in 1:13, to avoid holding', ' up an unattended session', '',
];
const CHOICES = [' Do you want to proceed?', ' ❯ 1. Yes', "   2. Yes, and don't ask again for scp commands in /work", '   3. No, and tell Claude what to do differently (esc)'];
/** A command no line of which was broken by the terminal: two lines of their own. */
const COMMAND = ['scp -q build/app.tar.gz optiplex:/tmp/app.tar.gz', "ssh optiplex 'cd /tmp && tar xzf app.tar.gz && rm -rf /tmp/old'"];
const NEW_LINE = String.fromCharCode(10);
/** One the terminal broke: its second line didn't fit after the first. */
const BROKEN = ["scp -q build/app.tar.gz optiplex:/tmp/app.tar.gz && ssh optiplex 'cd /tmp && tar", "xzf app.tar.gz && rm -rf /tmp/old'"];

/** @param {string[]} command @param {boolean} warned */
const screen = (command, warned) => [RULE, ' Bash command', ' Copy the build to the server and unpack it', DASHES, ...command, DASHES, ...(warned ? WARNING : []), ...CHOICES];

/**
 * Opens the dialog on a screen, with the command the hook passed; the choice picked lands in globalThis.__picked.
 * @param {string[]} lines
 * @param {string | null} [asked]
 */
const open = (lines, asked = null) => app.eval(async (t, lines, asked) => {
  const { readMenu } = await t.import('compactcard.js');
  const { showPreview } = await t.import('compactpreview.js');
  globalThis.__picked = null;
  showPreview(readMenu(lines), 'Claude', key => { globalThis.__picked = key; }, asked);
}, lines, asked);

/** Lights the theme. @param {string} name */
const theme = name => app.eval(async (t, name) => {
  const { GROUPS } = await t.import('store.js');
  (await t.import('preferences.js')).updateSettings(GROUPS.interface, { theme: name });
}, name);

/** Closes the dialog with ×, which picks nothing. */
const close = async () => {
  await app.click('.cv-preview [data-cancel]');
  await app.waitFor('.cv-preview', { gone: true });
};

before(async () => {
  app = await startApp({ name: 'permission-dialog' });
  await app.waitFor('.xterm');
  await app.eval(async t => (await t.import('preferences.js')).updateSettings('agents', { askView: 'command' }));
});
after(async () => { await app?.stop({ failed }); });

step('the warning comes first, the command as drawn, and No is lit and has the focus', async () => {
  await open(screen(COMMAND, true), COMMAND.join(NEW_LINE));
  await app.waitFor('.cv-preview .ask-warning');
  assert.equal(await app.text('.cv-preview .ask-warning h3'), 'Read this command before you allow it');
  assert.match(await app.text('.cv-preview .ask-warning p'), /^Claude Code can't be sure it read this command/);
  assert.deepEqual(await app.eval(t => t.$$('.cv-preview [data-shows="command"] .ask-line').map(l => l.textContent)), COMMAND);
  assert.equal(await app.eval(t => t.$('.cv-preview .ask-choices .primary').dataset.choice), '3');
  assert.equal(await app.eval(t => t.$('.cv-preview :focus')?.dataset.choice), '3', 'Enter picks No');
  assert.match(await app.text('.cv-preview [data-left]'), /^1:1\d$/);
  await theme('light');
  await app.screenshot('permission-command-light');
  await theme('dark');
  await app.screenshot('permission-command-dark');
});

step('Steps reads the command out, each step with its text, and is the setting', async () => {
  await app.click('.cv-preview [data-view="steps"]');
  await until(() => app.eval(t => !t.$('.cv-preview [data-shows="steps"]').hidden), 'the steps show');
  const top = '.cv-preview [data-shows="steps"] > .ask-steps > li > div';
  assert.deepEqual(await app.eval((t, s) => t.$$(`${s} > .ask-says`).map(e => e.textContent.replace(/\s+/g, ' ').trim()), top),
    ['Copies build/app.tar.gz to optiplex as /tmp/app.tar.gz', 'On optiplex runs']);
  assert.deepEqual(await app.eval((t, s) => t.$$(`${s} > .ask-raw`).map(e => e.textContent), top), COMMAND);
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

step("a command the terminal broke shows as drawn, the broken line marked, and isn't read out", async () => {
  await open(screen(BROKEN, false));
  await app.waitFor('.cv-preview [data-shows="steps"] .ask-note');
  assert.equal(await app.text('.cv-preview [data-shows="steps"] .ask-note'), "Can't split this command into steps: the terminal broke its long lines.");
  assert.deepEqual(await app.eval(t => t.$$('.cv-preview [data-shows="command"] .ask-line.broken').map(l => l.textContent)), [BROKEN[1]]);
  await app.screenshot('permission-broken-light');
});

step("a command the hook didn't pass isn't read out, though no line of it looks broken", async () => {
  await close();
  await open(screen(COMMAND, false));
  await app.waitFor('.cv-preview [data-shows="steps"] .ask-note');
  assert.equal(await app.text('.cv-preview [data-shows="steps"] .ask-note'), "Can't split this command into steps: Claude Code didn't pass it on.");
  await close();
  await open(screen(BROKEN, false));
  await app.waitFor('.cv-preview [data-shows="steps"] .ask-note');
});

step('without a warning, Close has the focus: Enter closes and answers nothing', async () => {
  assert.equal(await app.eval(t => t.$('.cv-preview :focus')?.hasAttribute('data-cancel')), true);
  assert.equal(await app.eval(t => t.$('.cv-preview .ask-choices .primary').dataset.choice), '1', "the agent's own pointer is lit");
  await app.key('.cv-preview [data-cancel]', 'Enter');
  await app.waitFor('.cv-preview', { gone: true });
  assert.equal(await app.eval(() => globalThis.__picked), null);
});

step("Enter on the switch is the switch's, not the dialog's: it stays open", async () => {
  await open(screen(COMMAND, false), COMMAND.join(NEW_LINE));
  await app.waitFor('.cv-preview .ask-steps');
  await app.key('.cv-preview [data-view="command"]', 'Enter');
  assert.equal(await app.eval(t => !!t.$('.cv-preview')), true);
  await close();
  assert.equal(await app.eval(() => globalThis.__picked), null, 'Close picks nothing');
});
