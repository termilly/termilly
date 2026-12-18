// Tests for the compact view's drawer (src/Termilly.Desktop/wwwroot/js/compactdrawer.js): whether a drawer left open
// still shows the agent's input line, or only rows a closed prompt of its own left blank.
// Run with: node --test tests/js/compactdrawer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { drawerHolds, liveRow, typedPrompt, suggestedPrompt, inputLine, inputRow, isMenuPointer, keyedPanelRow } = await import('../../src/Termilly.Desktop/wwwroot/js/compactdrawer.js');

/**
 * A terminal showing these rows, with no scrollback, and its cursor on a row.
 * @param {string[]} rows
 * @param {number} cursorY
 */
const termOf = (rows, cursorY) => ({
  buffer: { active: { baseY: 0, length: rows.length, cursorY, getLine: (/** @type {number} */ y) => ({ translateToString: () => rows[y], getCell: () => ({ isDim: () => false }) }) } },
});

const RULE = '─'.repeat(40);

test('the input line still in the drawer keeps it', () => {
  const term = termOf(['● Done.', '', RULE, '> fix the tests', RULE, '  ? for shortcuts'], 3);
  assert.equal(drawerHolds(term, 2), true);
});

test('a rating prompt answered: the input line moved up out of the drawer, which closes', () => {
  const term = termOf(['● Done.', '', RULE, '> ', RULE, '', '', ''], 3);
  assert.equal(drawerHolds(term, 5), false);
});

test('only blank rows left in the drawer close it, wherever the cursor is', () => {
  const term = termOf(['● Done.', RULE, '> ', RULE, '', '', ''], 6);
  assert.equal(drawerHolds(term, 4), false);
});

test('a command of its own run from the drawer (/model fable): the input line is empty again, which closes it', () => {
  const rows = ['> /model fable', '  ⎿  Set model to Fable 5.2', '', RULE, '> ', RULE, '  ctx 0%', '  ⏵⏵ auto mode on'];
  assert.equal(drawerHolds(termOf(rows, 4), 0), false);
  assert.equal(drawerHolds(termOf(rows, 7), 0), false, 'with the cursor parked on the footer too');
});

test("an input line whose end isn't drawn yet isn't known to be empty: the drawer stays", () => {
  assert.equal(drawerHolds(termOf(['', '> first line', '  second line'], 2), 0), true);
});

test('no drawer row: nothing to hold', () => {
  assert.equal(drawerHolds(termOf(['> '], 0), -1), false);
});

test("a list of the agent's own opens the drawer as a list, so it closes once the list goes", () => {
  const rows = ['● Done.', '', ' Select model', '', ' ❯ 1. Default', '   2. Opus', '   3. Haiku', '', ' Enter to confirm · Esc to exit'];
  const found = liveRow(/** @type {any} */ ({ view: { term: termOf(rows, 8) }, agent: { state: 'idle' } }));
  assert.equal(found.menu, true);
  assert.ok(found.row >= 0 && found.row <= 4);
});

test('words typed in the input line open the drawer, not as a list', () => {
  const term = termOf(['● Done.', RULE, '> fix the tests', RULE], 2);
  term.buffer.active.cursorX = 10;
  assert.deepEqual(liveRow(/** @type {any} */ ({ view: { term }, agent: { state: 'idle' } })), { row: 1, menu: false });
});

test("a start menu half drawn (Codex's hooks review, its pointer's row alone) isn't words typed: no drawer", () => {
  const rows = ['PS D:\\repo> codex', '', '  Hooks need review', '  9 hooks are new or changed.', '', '', '› 1. Review hooks'];
  for (const [last, cursorX] of /** @type {[string, number][]} */ ([['› 1. Review hooks', 17], ['› 1.', 4], ['›', 1]])) {
    const term = termOf([...rows.slice(0, -1), last], 6);
    term.buffer.active.cursorX = cursorX;
    assert.equal(liveRow(/** @type {any} */ ({ view: { term } }), true).row, -1, last);
  }
});

test('a prompt that starts with a number, typed once the agent has started, opens the drawer', () => {
  const term = termOf(['● Done.', '', '› 1. Fix the tests', '', '  ← for agents'], 2);
  term.buffer.active.cursorX = 18;
  assert.deepEqual(liveRow(/** @type {any} */ ({ view: { term }, agent: { state: 'idle' } })), { row: 1, menu: false });
});

/**
 * A terminal of 60 columns showing these rows, its cursor at a column of a row; a dim row's text is drawn dim (as an
 * agent draws the hint in an empty input line).
 * @param {string[]} rows
 * @param {number} cursorY
 * @param {number} cursorX
 * @param {number} [dimRow]
 */
const typedTerm = (rows, cursorY, cursorX, dimRow = -1) => {
  const term = /** @type {any} */ ({ cols: 60, ...termOf(rows, cursorY) });
  term.buffer.active.cursorX = cursorX;
  term.buffer.active.getLine = (/** @type {number} */ y) => ({ translateToString: () => rows[y], getCell: () => ({ isDim: () => y === dimRow }) });
  return term;
};

test("the agent's hint in an empty input line doesn't keep the drawer", () => {
  const term = typedTerm(['● Done.', '', RULE, '> Try "fix the tests"', RULE, '  ? for shortcuts'], 3, 2, 3);
  assert.equal(drawerHolds(term, 2), false);
});

const CLAUDE_FOOTER =['  Opus 5.5', '  ⏵⏵ auto mode on (shift+tab to cycle)'];
const CODEX_FOOTER = ['', '  GPT-6.2-Sol default · /tmp', '  ← for agents · ? for shortcuts'];

test("Claude Code's unsent prompt: wrapped rows run on, a new line stays one, and its keys clear it", () => {
  const rows = [' ▐▛███▛█   Claude Code', '', RULE, '❯ hello world this is a long prompt that will surely wrap',
    '  onto the next row of the box', '  second line here', RULE, ...CLAUDE_FOOTER];
  const typed = typedPrompt(typedTerm(rows, 5, 18));
  const text = 'hello world this is a long prompt that will surely wrap onto the next row of the box\nsecond line here';
  assert.equal(typed?.text, text);
  const keys = text.length;
  assert.equal(typed?.clear, '\x1b[3~'.repeat(keys + 3) + '\x7f'.repeat(keys));
});

test("Codex's unsent prompt, blank lines in it kept and the ones after it left out", () => {
  const rows = ['  >_ OpenAI Codex', '', '', '› aa', '', '  bb', '', '', ...CODEX_FOOTER];
  assert.equal(typedPrompt(typedTerm(rows, 7, 2))?.text, 'aa\n\nbb');
});

test("an empty input line's hint is no prompt", () => {
  assert.equal(typedPrompt(typedTerm(['', RULE, '❯ Try "fix lint errors"', RULE, ...CLAUDE_FOOTER], 2, 2, 2)), null);
  assert.equal(typedPrompt(typedTerm(['', '', '› Ask Codex to do anything', ...CODEX_FOOTER], 2, 2, 2)), null);
});

test("the prompt Claude Code suggests is its empty input line's dim text, but for its Try hint", () => {
  assert.equal(suggestedPrompt(typedTerm(['', RULE, '❯ commit this', RULE, ...CLAUDE_FOOTER], 2, 2, 2)), 'commit this');
  assert.equal(suggestedPrompt(typedTerm(['', RULE, '❯ Try "fix lint errors"', RULE, ...CLAUDE_FOOTER], 2, 2, 2)), null);
  assert.equal(suggestedPrompt(typedTerm(['', RULE, '❯ commit this', RULE, ...CLAUDE_FOOTER], 2, 13)), null);
  assert.equal(suggestedPrompt(typedTerm(['', RULE, '❯ ', RULE, ...CLAUDE_FOOTER], 2, 2, 2)), null);
  assert.equal(suggestedPrompt(typedTerm(['', RULE, `❯ ${'界'.repeat(28)}`, '  hi', RULE, ...CLAUDE_FOOTER], 2, 2, 2)), `${'界'.repeat(28)} hi`);
  assert.equal(suggestedPrompt(typedTerm(['', RULE, '❯ commit this', RULE, ...CLAUDE_FOOTER], 5, 0, 2)), null);
});

test('a prompt with the caret moved to its start is still a prompt', () => {
  assert.equal(typedPrompt(typedTerm(['', RULE, '❯ fix the tests', RULE, ...CLAUDE_FOOTER], 2, 2))?.text, 'fix the tests');
});

test('the text the keys typed is taken where the screen shows the same, with its line breaks and spaces', () => {
  const rows = ['', RULE, `❯ ${'a'.repeat(58)}`, '  next', RULE];
  const exact = `${'a'.repeat(58)}
next `;
  const typed = typedPrompt(typedTerm(rows, 3, 6), () => exact);
  assert.equal(typed?.text, exact);
  assert.equal(typed?.clear, '\x1b[3~'.repeat(exact.length + 2) + '\x7f'.repeat(exact.length));
});

test('a paste or a picture the agent shows folded up stays where it is', () => {
  assert.equal(typedPrompt(typedTerm(['', RULE, '❯ look at [Pasted text #1 +20 lines]', RULE], 2, 37)), null);
  assert.equal(typedPrompt(typedTerm(['', RULE, '❯ [Image #1] what is this', RULE], 2, 25)), null);
});

test("a folded paste the keys typed is taken whole, and all of what's shown is cleared", () => {
  const shown = 'look at [Pasted text #1 +2 lines]';
  const typed = typedPrompt(typedTerm(['', RULE, `❯ ${shown}`, RULE], 2, 35), () => 'look at a\nb\nc');
  assert.equal(typed?.text, 'look at a\nb\nc');
  assert.equal(typed?.clear, '\x1b[3~'.repeat(shown.length + 1) + '\x7f'.repeat(shown.length));
});

test('an input line whose top is off the screen stays where it is', () => {
  assert.equal(typedPrompt(typedTerm(['  more of it', '  and the end', RULE, ...CLAUDE_FOOTER], 1, 13)), null);
});

test('a word too long for a row runs on with no space', () => {
  const long = `❯ ${'a'.repeat(58)}`;
  assert.equal(typedPrompt(typedTerm(['', RULE, long, '  bcd', RULE], 3, 5))?.text, `${'a'.repeat(58)}bcd`);
});

test('a line of ─ typed in the prompt is part of it, not the rule under it', () => {
  const rows = ['', RULE, '❯ above', '  ───', '  below', RULE, ...CLAUDE_FOOTER];
  assert.equal(typedPrompt(typedTerm(rows, 2, 7))?.text, 'above\n───\nbelow');
});

test('spaces typed at the start of the prompt are kept', () => {
  assert.equal(typedPrompt(typedTerm(['', RULE, '❯   indented', RULE], 2, 12))?.text, '  indented');
});

test('a "> " line typed after a blank line is part of the prompt, not where it starts', () => {
  const rows = ['', RULE, '❯ first', '', '  > second', RULE, ...CLAUDE_FOOTER];
  assert.equal(typedPrompt(typedTerm(rows, 4, 5))?.text, 'first\n\n> second');
});

test("a named session's rule, its name in it, is a rule: its suggestion stays, the last prompt and reply above don't move", () => {
  // Claude Code writes a named session's name into the rule over its input; the prompt above was looked for instead.
  const named = `${'─'.repeat(30)} firmbite-next-steps ─`;
  const rows = ['❯ how are ya?', '', '● Doing well, thanks.', '', '✻ Sautéed for 3s', '', named, '❯ start on #114', RULE, ...CLAUDE_FOOTER];
  assert.equal(typedPrompt(typedTerm(rows, 7, 2, 7)), null);
  assert.equal(suggestedPrompt(typedTerm(rows, 7, 2, 7)), 'start on #114');
});

test('a named rule counts from the left edge only: indented, it is a command text line', async () => {
  const { isRule } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
  assert.equal(isRule(`${'─'.repeat(30)} my-session ─`), true);
  assert.equal(isRule(`   ${'─'.repeat(8)} section ${'─'.repeat(8)}`), false);
  assert.equal(isRule(`   ${'─'.repeat(40)}`), true);
});

test("Claude Code's no-break space after its mark isn't part of the prompt", () => {
  const rows = ['● Working', '', RULE, '❯\u00a0next: write a summary', RULE, ...CLAUDE_FOOTER];
  assert.equal(typedPrompt(typedTerm(rows, 3, 23))?.text, 'next: write a summary');
});

test('an input line of only pictures keeps the prompt box (no drawer); words with them still open it', () => {
  const tabOf = (/** @type {string} */ row) => /** @type {any} */ ({ view: { term: typedTerm(['● Done.', RULE, row, RULE], 2, row.length) }, agent: { state: 'idle' } });
  assert.deepEqual(liveRow(tabOf('❯ [Image #1] [Image #2] ')), { row: -1, menu: false });
  assert.deepEqual(liveRow(tabOf('❯ [Image #1] what is this')), { row: 1, menu: false });
});

test('the input line is read whole for its pictures, a wrapped one too; a mark in the conversation above is not in it', () => {
  assert.equal(inputLine(typedTerm(['● See [Image #4] above', '', RULE, '❯ [Image #1]compare [Image #2] with', RULE], 3, 30)), '[Image #1]compare [Image #2] with');
  const wide = 'x'.repeat(50);
  assert.equal(inputLine(typedTerm(['', RULE, `❯ ${wide} [Image`, '  #1] after', RULE], 3, 10)), `${wide} [Image #1] after`);
  // An empty line's dim hint is not a line.
  assert.equal(inputLine(typedTerm(['', RULE, '❯ Try "fix lint errors"', RULE], 2, 2, 2)), null);
});

test('keys are counted only on an input line of one row: where a wrapped one breaks is a guess', () => {
  assert.equal(inputRow(typedTerm(['', RULE, '❯ [Image #1] see', RULE], 2, 16)), '[Image #1] see');
  assert.equal(inputRow(typedTerm(['', RULE, `❯ ${'x'.repeat(50)} [Image`, '  #1] after', RULE], 3, 10)), null);
});

test('a picture drawn dim at the start of the input line is a picture, not the hint of an empty one', () => {
  assert.equal(inputLine(typedTerm(['', RULE, '❯ [Image #1] ', RULE], 2, 13, 2)), '[Image #1]');
  assert.equal(inputLine(typedTerm(['', RULE, '❯ [Image #1] see this', RULE], 2, 21, 2)), '[Image #1] see this');
});

// A "/" command's panel (Claude Code 2.1): it takes the input box's place under a rule, with no numbers on its items.
const W = '─'.repeat(80);
const CONFIG = ['', '', '❯ /config', '', W, '  Settings  Status   Config   Usage   Stats', '', '  ⌕ Search settings…', '',
  '  ❯ Auto-compact                                on', '    Show tips                                   on', '    ↓ 39 more', '',
  '  ↓ to navigate · ↑ to switch tabs · Esc to go back', ''];
const MCP = ['', '❯ /mcp', '', W, '  MCP servers', '  2 servers', '', '  ❯ ✔ claude-artifacts            42 tools',
  '    ✔ easel                       1 tool', '', '  ↑/↓ to navigate · Enter to view · Esc to close'];
const RESUME = ['❯ /resume', '', W, '  Resume session', '', '  ⌕ type to search', '', '  No sessions in this project yet', '',
  '  ctrl+a to show all projects · Esc to close', '', '', '', ''];
/** The plain prompt after a command that only printed (/agents), the cursor in the input line. */
const PRINTED = ['❯ /agents', '  ⎿  The /agents wizard has been removed.', '', W, '❯ ', W, '  Opus 5.5', '  ⏵⏵ auto mode on (shift+tab to cycle)'];
const idleOn = (/** @type {string[]} */ rows, /** @type {number} */ cursorY, state = 'idle', kind = 'claude') =>
  liveRow(/** @type {any} */ ({ view: { term: termOf(rows, cursorY) }, agent: { state, kind, source: 'hooks' } }));

test("a / command's panel without numbers opens the drawer from its rule, as a list", () => {
  assert.deepEqual(idleOn(CONFIG, 7), { row: 4, menu: true });
  assert.deepEqual(idleOn(MCP, 7), { row: 3, menu: true });
  assert.deepEqual(idleOn(RESUME, 12), { row: 2, menu: true });
});

test('the plain prompt after a command that only printed opens no drawer', () => {
  assert.deepEqual(idleOn(PRINTED, 4), { row: -1, menu: false });
});

test('a panel while the agent works or waits on a question opens no drawer', () => {
  assert.deepEqual(idleOn(CONFIG, 7, 'working'), { row: -1, menu: false });
  assert.deepEqual(idleOn(CONFIG, 7, 'needs-input'), { row: -1, menu: false });
});

test("Codex's rule between turns opens no drawer", () => {
  const rows = ['• Fixed the date check.', '', '─ Worked for 12s ' + '─'.repeat(40), '', '• Ran the tests: all pass.', '', '› ', '', '  gpt-5.5 · 80% left'];
  assert.deepEqual(idleOn(rows, 6, 'idle', 'codex'), { row: -1, menu: false });
});

test("the cursor on the footer under the empty prompt: the input box's lower rule is no panel", () => {
  const rows = ['● Done.', '', W, '❯ ', W, '  Opus 5.5', '  ⏵⏵ auto mode on (shift+tab to cycle)'];
  assert.deepEqual(idleOn(rows, 6), { row: -1, menu: false });
});

test('a panel whose rule scrolled just above the screen opens the drawer on the whole screen', () => {
  const lines = [...MCP.slice(0, 3), W, ...MCP.slice(4)];
  const term = termOf(lines, 6);
  term.buffer.active.baseY = 4;
  // The screen is the rows from the panel's title down; the cursor counts from the screen's top.
  assert.deepEqual(liveRow(/** @type {any} */ ({ view: { term }, agent: { state: 'idle', kind: 'claude', source: 'hooks' } })), { row: 0, menu: true });
});

// Codex 0.178's /status: a panel with no rule above it, ended by a footer of keys (as on the user's screen).
const STATUS = ['  Worked for 1m 18s • 07:09', '', '• Model changed to gpt-6.2-astra medium for this session only', '', '',
  '  >_ Session status                                       v0.178.0', '', '   Overview   Configuration   Session', '',
  '  Model:               GPT-6.2-Astra (reasoning medium, summaries auto)', '  5h limit:            [███░] 98% left', '', '',
  '  ←/→ tabs · ↑/↓/j/k select · c copy all · u usage settings · esc close'];
// Copilot's /mcp: a panel on the whole screen.
const COPILOT_MCP = [' MCP', ' [Installed (0)]  Online', ' / Filter by name, description, or source…', '', '   +  Add MCP server…',
  '      Configure a new MCP server', '', '', '', ' ←/→ switch view · ↑/↓ select row · / search · enter add · r refresh · esc close'];

test("a / command's panel with no rule opens the drawer from the blank row above its title, as a list", () => {
  assert.deepEqual(idleOn(STATUS, 13, 'idle', 'codex'), { row: 4, menu: true });
  assert.deepEqual(idleOn(COPILOT_MCP, 2, 'idle', 'copilot'), { row: 0, menu: true });
});

test("Copilot's panels: one between rules over its timeline, one whose footer wraps onto a second row", () => {
  const agents = [' ● MCP Servers reloaded: 0 servers connected', '', '', '', W, '', ' Custom Agents', '',
    ' No custom agents found in this workspace yet.', '', '', ' n new agent · ? learn more · esc cancel', '', W];
  assert.deepEqual(idleOn(agents, 7, 'idle', 'copilot'), { row: 3, menu: true });
  const sessions = ['  Current  [Sessions]  Issues   Pull requests   Gists', '', ' Source: [All]  Local   Remote', '',
    '   ❯ ● Session 1                       just now', '', '', ' / search · ↑/↓ navigate · enter open · n new session · e',
    ' environments · esc cancel'];
  assert.deepEqual(idleOn(sessions, 8, 'idle', 'copilot'), { row: 0, menu: true });
});

test("Copilot's plain screen, its prompt between rules, is no panel", () => {
  const plain = [' ● MCP Servers reloaded', '', '', W, '❯ ', W, ' ← open sidebar · Interactive · / commands · ? help · tab next tab'];
  assert.deepEqual(idleOn(plain, 4, 'idle', 'copilot'), { row: -1, menu: false });
});

test("a footer that doesn't say Esc leaves, or the agent's prompt above it, is no panel", () => {
  const idle = ['• Fixed the date check.', '', '', '› Ask Codex to do anything', '', '  ← for agents · ? for shortcuts'];
  assert.deepEqual(idleOn(idle, 3, 'idle', 'codex'), { row: -1, menu: false });
  const working = ['• Working (5s • esc to interrupt)', '', '', '› ', '', '  gpt-5.5 · 80% left'];
  assert.deepEqual(idleOn(working, 3, 'idle', 'codex'), { row: -1, menu: false });
  const prompt = ['• Done.', '', '', '› ', '', '  esc to go back'];
  assert.deepEqual(idleOn(prompt, 3, 'idle', 'codex'), { row: -1, menu: false });
  const typed = ['• Done.', '', '', '› How does esc close the panel · in Codex?'];
  assert.deepEqual(idleOn(typed, 3, 'idle', 'codex'), { row: -1, menu: false }, 'words typed at the prompt');
});

test("Codex drawing a menu a row at a time: its pointer on the first choice, whole or cut off, isn't its input line, though it starts with the same mark", () => {
  assert.equal(isMenuPointer('› 1. Review hooks'), true);
  assert.equal(isMenuPointer('  › 2. Trust all and continue'), true);
  assert.equal(isMenuPointer('› Explain this codebase'), false);
  assert.equal(isMenuPointer('›'), true, 'drawn up to its mark');
  assert.equal(isMenuPointer('› 1.'), true, 'drawn up to its number');
  assert.equal(isMenuPointer('› 12 files changed'), false);
});

/** Copilot's /tasks: a panel in a frame of its own, its keys in the frame's last row (Copilot 1.0.128). */
const TASKS = [
  '┃ All five ran successfully.',
  '',
  '╭──────────────────────────────────────────╮',
  '│ Tasks                                    │',
  '│ ──────────────────────────────────────── │',
  '│ Subagents                                │',
  '│  No subagents                            │',
  '│                                          │',
  '│ a levels:all · f finished:hidden · esc close │',
  '╰──────────────────────────────────────────╯',
];

test('a panel in a frame of its own opens the drawer from the row above the frame, a subscreen too', () => {
  assert.equal(keyedPanelRow(TASKS), 1);
  const detail = [...TASKS.slice(0, 8), '│ ↑↓ select · enter open · esc back │', TASKS[9], '', ''];
  assert.equal(keyedPanelRow(detail), 1);
  // Its top off the screen: from the screen's top.
  assert.equal(keyedPanelRow(TASKS.slice(4)), 0);
});

test('a frame with no keys that leave it is no panel to open on (a welcome box)', () => {
  assert.equal(keyedPanelRow(['╭──────────╮', '│ Welcome  │', '│ Tips: /help │', '╰──────────╯']), -1);
});
