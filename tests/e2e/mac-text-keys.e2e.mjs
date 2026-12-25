// macOS's text keys in a terminal, as in VS Code's: Option+arrows a word, Cmd+arrows the line's ends, Option and Cmd
// with Backspace delete, with Shift they select; Cmd+Option+arrows move between terminals and panels. Run on macOS:
// E2E_APP=<termilly> node --test tests/e2e/mac-text-keys.e2e.mjs
// Covers: js/mactextkeys.js js/keyselect.js js/terminals.js js/main.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

const onMac = process.platform === 'darwin';
let app;
let failed = false;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, { skip: !onMac && 'macOS only' }, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

const OPT = { altKey: true };
const CMD = { metaKey: true };

/**
 * Keys pressed in the focused terminal, one by one: a string is typed a character at a time, [key, modifiers] goes down
 * where Termilly's key hooks see it (a made-up key event types nothing in xterm by itself, so a plain key is typed).
 * @param {Array<string | [string, object]>} keys
 */
const press = keys => app.eval(async (t, keys) => {
  const { focusedTab } = await t.import('panes.js');
  const term = focusedTab().view.term;
  term.focus();
  const down = async (key, mods = {}) => {
    const init = { key, bubbles: true, cancelable: true, ...mods };
    const kept = term.textarea.dispatchEvent(new globalThis.KeyboardEvent('keydown', init));
    term.textarea.dispatchEvent(new globalThis.KeyboardEvent('keyup', init));
    if (kept && !Object.keys(mods).length && key.length === 1) term.input(key, true);
    await new Promise(resolve => setTimeout(resolve, 40));
  };
  for (const k of keys) {
    if (k === 'Enter') term.input('\r', true);
    else if (typeof k === 'string') for (const ch of k) await down(ch);
    else await down(k[0], k[1]);
  }
}, keys);

/** The focused terminal's lines, trimmed. */
const lines = () => app.eval(async t => {
  const { focusedTab } = await t.import('panes.js');
  const buffer = focusedTab().view.term.buffer.active;
  return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true) ?? '');
});

/** Runs a line built with keys, and waits for what it prints. @param {Array<string | [string, object]>} keys @param {string} printed */
async function runs(keys, printed) {
  await press(keys);
  const end = Date.now() + 8000;
  let seen = [];
  while (Date.now() < end) {
    seen = await lines();
    if (seen.some(line => line === printed)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.fail(`no line "${printed}" in:\n${seen.filter(Boolean).slice(-8).join('\n')}`);
}

before(async () => {
  app = await startApp({ name: 'mac-text-keys' });
  await app.waitFor('.pane .xterm');
  await new Promise(resolve => setTimeout(resolve, 1500)); // the shell's first prompt
});

after(async () => { await app?.stop({ failed }); });

step('Option+Left moves a word back', async () => {
  await runs(['echo one two three', ['ArrowLeft', OPT], ['ArrowLeft', OPT], 'X', 'Enter'], 'one Xtwo three');
});

step('Cmd+Left and Cmd+Right go to the line\'s start and end', async () => {
  await runs(['cho mid', ['ArrowLeft', CMD], 'e', ['ArrowRight', CMD], 'dle', 'Enter'], 'middle');
});

step('Option+Backspace deletes a word, Cmd+Backspace the line before the cursor', async () => {
  await runs(['echo keep drop', ['Backspace', OPT], 'Enter'], 'keep');
  await runs(['not a command', ['Backspace', CMD], 'echo clean', 'Enter'], 'clean');
});

step('Option+Shift+Left selects a word, Cmd+Shift+Left to the line\'s start', async () => {
  await press(['echo sel word', ['ArrowLeft', { altKey: true, shiftKey: true }]]);
  const selected = () => app.eval(async t => (await t.import('panes.js')).focusedTab().view.term.getSelection());
  assert.equal(await selected(), 'word');
  await press([['ArrowLeft', { metaKey: true, shiftKey: true }]]);
  assert.match(await selected(), /echo sel word$/);
  await press([['Backspace', CMD]]);
});

step('Option+Left stays in the terminal; Cmd+Option+Left moves to the pane on the left', async () => {
  const focused = () => app.eval(async t => (await t.import('panes.js')).focusedTab().id);
  const first = await focused();
  await app.eval(async t => (await t.import('panes.js')).splitFocused('row'));
  await new Promise(resolve => setTimeout(resolve, 1500));
  const second = await focused();
  assert.notEqual(second, first);
  await press([['ArrowLeft', OPT]]);
  assert.equal(await focused(), second, 'Option+Left is a word, not a pane');
  await press([['ArrowLeft', { metaKey: true, altKey: true }]]);
  assert.equal(await focused(), first);
});
