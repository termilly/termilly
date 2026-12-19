// Tests for an agent's first run in the Chat view (src/Termilly.Desktop/wwwroot/js/compactsetup.js): its setup screens,
// as Claude Code 2.1.351 and Codex 0.178 draw them, are told from its own prompt and from the shell above it.
// Run with: node --test tests/js/compactsetup.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { setupOnScreen, setupWatch, SETUP_AFTER_MS, pickerOnScreen, signInWatch } = await import('../../src/Termilly.Desktop/wwwroot/js/compactsetup.js');
const { liveRow } = await import('../../src/Termilly.Desktop/wwwroot/js/compactdrawer.js');

/**
 * A terminal showing these rows, with its cursor on one, and this many lines scrolled above them.
 * @param {string[]} rows
 * @param {number} cursorY
 * @param {{ type?: string, above?: number }} [how]
 */
const termOf = (rows, cursorY, { type = 'normal', above = 0 } = {}) => ({
  buffer: { active: { type, baseY: above, length: above + rows.length, cursorY, cursorX: 1, getLine: (/** @type {number} */ y) => ({ translateToString: () => rows[y - above] ?? '', getCell: () => ({ isDim: () => false }) }) } },
});
/** The command running in the terminal, its output starting on this line. @param {number} line */
const startedAt = line => ({ outputMarker: { line, isDisposed: false }, outputOffset: 0 });

const theme = [" Let's get started.", '', ' Choose the text style that looks best with your terminal', ' To change this later, run /theme', '',
  ' ❯ ✔ Auto (match terminal)', '     Dark mode', '     Light mode', '', ` ${'╌'.repeat(40)}`, '  1  function greet() {', ` ${'╌'.repeat(40)}`, '',
  ' ↑/↓ to navigate · enter to continue · ctrl+t to disable highlighting'];
const THEME_CURSOR = 5;
const apiKey = ["  Welcome to Codex, OpenAI's command-line coding agent", '', '> Use your own OpenAI API key for usage-based billing', '',
  '  Paste or type your API key below.', '', `╭API key${'─'.repeat(30)}╮`, '│Paste or type your API key           │', `╰${'─'.repeat(37)}╯`, '  Press enter to save', '  Press esc to go back'];
const RULE = '─'.repeat(40);
const prompt = [' ▐▛███▛█   Claude Code v2.1.351', '', RULE, '❯ Try "refactor <filepath>"', RULE, '  ? for shortcuts'];

test("Claude Code's theme picker, which the drawer can't read as a list, is setup", () => {
  const term = termOf(theme, THEME_CURSOR);
  assert.equal(liveRow(/** @type {any} */ ({ view: { term } })).row, -1);
  assert.equal(setupOnScreen(term, {}), true);
});

test('its own prompt is not, with the cursor in it or parked on the footer', () => {
  assert.equal(setupOnScreen(termOf(prompt, 3), {}), false);
  assert.equal(setupOnScreen(termOf(prompt, 5), {}), false);
});

test("the shell's lines above don't count: nothing drawn yet, whatever the shell's prompt looks like", () => {
  const shell = ['~/code', '❯ claude', '', ''];
  assert.equal(setupOnScreen(termOf(shell, 2), { running: startedAt(2) }), null);
  assert.equal(setupOnScreen(termOf(shell, 2, { above: 50 }), { running: startedAt(52) }), null, 'with lines scrolled above');
  assert.equal(setupOnScreen(termOf(['', '❯ claude', ...theme], THEME_CURSOR + 2), { running: startedAt(2) }), true);
});

test('a command line scrolled away leaves the whole screen to look at', () => {
  assert.equal(setupOnScreen(termOf(theme, THEME_CURSOR, { above: 50 }), { running: startedAt(40) }), true);
});

const codex = { fullScreenOnly: true, mark: '›' };

test("Codex's API key is setup, though its heading starts as an input line may; the lines it prints as it updates itself are not", () => {
  assert.equal(setupOnScreen(termOf(apiKey, 7, { type: 'alternate' }), { ...codex, running: startedAt(5) }), true);
  assert.equal(setupOnScreen(termOf(['', 'Updating Codex via `npm install -g @openai/codex`...'], 1), codex), false);
  assert.equal(setupOnScreen(termOf(['  >_ OpenAI Codex', '', '› Ask Codex to do anything', '', '  100% context left'], 2, { type: 'alternate' }), codex), false, 'nor its own prompt');
});

/** A watch on a clock the test moves. */
const watching = () => { let now = 1000; return { watch: setupWatch(() => now), tick: (/** @type {number} */ ms) => { now += ms; } }; };

test('a screen counts once it has stayed, however much it moves meanwhile', () => {
  const { watch, tick } = watching(), tab = {};
  assert.equal(watch.msLeft(tab, true), SETUP_AFTER_MS);
  tick(SETUP_AFTER_MS - 1);
  assert.equal(watch.msLeft(tab, true), 1);
  tick(1);
  assert.equal(watch.msLeft(tab, true), 0);
});

test('a blank screen between two leaves it open, and is none on its own', () => {
  const { watch, tick } = watching(), tab = {};
  assert.equal(watch.msLeft(tab, null), null);
  watch.msLeft(tab, true);
  tick(SETUP_AFTER_MS);
  assert.equal(watch.msLeft(tab, null), 0);
});

test("the agent's prompt ends it at once, and the next setup waits again", () => {
  const { watch, tick } = watching(), tab = {};
  watch.msLeft(tab, true);
  tick(SETUP_AFTER_MS);
  assert.equal(watch.msLeft(tab, false), null);
  assert.equal(watch.msLeft(tab, true), SETUP_AFTER_MS);
});

// Copilot 1.0.129, started signed out: the picker stands where its input box does.
const signInPicker = ['  Current   Sessions   Issues   Pull requests   Gists', '', ' ● MCP Servers reloaded: 1 server connected', '',
  ' How do you want to sign in?', '', ' ❯ 1. Sign in with your browser (recommended)', '   2. Sign in with a device code', '',
  ' ↑/↓ to navigate · enter to select', ''];
const copilotPrompt = [' ● MCP Servers reloaded: 1 server connected', '', '╻▄▄▄▄▄▄▄▄▄▄', '┃ ', '╹▀▀▀▀▀▀▀▀▀▀ / commands · ? help'];
const permission = ['╭──────────────────────────────╮', '│ Run this command?            │', '│ ❯ 1. Yes                     │', '│   2. No                      │',
  '│ ↑/↓ to navigate · enter to select · esc to cancel │', '╰──────────────────────────────╯'];

test("Copilot's sign-in picker is one of its own; its input box, a permission's box and a list in its words are not", () => {
  assert.equal(pickerOnScreen(signInPicker), true);
  assert.equal(pickerOnScreen(copilotPrompt), false);
  assert.equal(pickerOnScreen(permission), false);
  assert.equal(pickerOnScreen([' Two ways:', '', ' ❯ 1. One', '   2. Two', '', ...copilotPrompt]), false);
  assert.equal(pickerOnScreen([' Press ↑/↓ to navigate · enter to select']), false, 'no choices above its keys');
});

test('a sign-in shows from its picker till the input box is back, through the screens between', () => {
  const watch = signInWatch(), tab = {};
  assert.equal(watch.shows(tab, false, false), false, 'the agent working, as ever');
  assert.equal(watch.shows(tab, true, false), true);
  assert.equal(watch.shows(tab, false, false), true, 'its device code, the wait for the browser');
  assert.equal(watch.shows(tab, false, true), false);
  assert.equal(watch.shows(tab, false, false), false);
});
