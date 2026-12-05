// Tests for a permission prompt sorted for the preview dialog (src/Termilly.Desktop/wwwroot/js/askprompt.js) and its
// command read out as steps (asksteps.js), with prompts as Claude Code 2.1 and Codex draw them.
// Run with: node --test tests/js/askprompt.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { readMenu } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
const { readAsk, unwrap } = await import('../../src/Termilly.Desktop/wwwroot/js/askprompt.js');
const { commandSteps, STEP_AFTER, PART } = await import('../../src/Termilly.Desktop/wwwroot/js/asksteps.js');

const DASHES = '╌'.repeat(80);
/** The prompt from the 2026-12-05 screenshot, as an 80-column terminal draws it. */
const SCREEN = [
  '─'.repeat(80),
  ' Bash command',
  ' Poll the page after opening the Files panel',
  DASHES,
  'S=C:/Users/milic/AppData/Local/Temp/claude/s/015035987070/scratchpad; cat >',
  "$S/dbg4.mjs <<'EOF'",
  'import { startApp } from',
  "'/home/aleksandar/Development/termilly-fileicons/tests/e2e/harness.mjs';",
  "const app = await startApp({ folder: '/tmp', name: 'dbg4' });",
  'try {',
  "  await app.waitFor('.xterm');",
  '} finally { await app.stop({ failed: false }); }',
  'EOF',
  'scp -q $S/dbg4.mjs optiplex:/tmp/fileicons-dbg4.mjs && ssh optiplex \'cd',
  "~/Development/termilly-fileicons && timeout 300 node /tmp/fileicons-dbg4.mjs",
  "2>&1 | tail -8'",
  DASHES,
  "Claude Code can't be sure it read this command the way the shell will, so it",
  "can't rule out a dangerous removal.",
  ' ⚠ Claude Code will automatically block this request in 1:13, to avoid holding',
  ' up an unattended session',
  '',
  '',
  ' Do you want to proceed?',
  ' ❯ 1. Yes',
  '   2. No',
];

const COMMAND = [
  "S=C:/Users/milic/AppData/Local/Temp/claude/s/015035987070/scratchpad; cat > $S/dbg4.mjs <<'EOF'",
  "import { startApp } from '/home/aleksandar/Development/termilly-fileicons/tests/e2e/harness.mjs';",
  "const app = await startApp({ folder: '/tmp', name: 'dbg4' });",
  'try {',
  "  await app.waitFor('.xterm');",
  '} finally { await app.stop({ failed: false }); }',
  'EOF',
  "scp -q $S/dbg4.mjs optiplex:/tmp/fileicons-dbg4.mjs && ssh optiplex 'cd ~/Development/termilly-fileicons && timeout 300 node /tmp/fileicons-dbg4.mjs 2>&1 | tail -8'",
].join('\n');

test("Claude Code's command prompt: heading, description, the command whole again, warning and countdown apart", () => {
  const ask = readAsk(/** @type {any} */ (readMenu(SCREEN)));
  assert.equal(ask.heading, 'Bash command');
  assert.equal(ask.description, 'Poll the page after opening the Files panel');
  assert.equal(ask.language, 'bash');
  assert.equal(ask.command, COMMAND);
  assert.equal(ask.warning, "Claude Code can't be sure it read this command the way the shell will, so it can't rule out a dangerous removal.");
  assert.equal(ask.blockIn, 73);
});

test('a command prompt with no warning has none, and no countdown', () => {
  const ask = readAsk(/** @type {any} */ (readMenu(['─'.repeat(40), ' PowerShell command', ' List files', '╌'.repeat(40), 'Get-ChildItem', '╌'.repeat(40), ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No'])));
  assert.deepEqual([ask.command, ask.language, ask.warning, ask.blockIn], ['Get-ChildItem', 'powershell', '', null]);
});

test('lines of their own stay apart: indented ones, and ones the next word would have fitted after', () => {
  assert.deepEqual(unwrap(['echo aaaaaaaa', 'ls', 'if x; then', '  y', 'fi'], 40), ['echo aaaaaaaa', 'ls', 'if x; then', '  y', 'fi']);
  assert.deepEqual(unwrap(['abcdefghij', 'klm'], 10), ['abcdefghijklm'], 'a full row was cut inside a word');
  assert.deepEqual(unwrap(['abc def ghij', 'klm'], 12), ['abc def ghij klm'], 'a full row of words was broken between two');
  assert.deepEqual(unwrap(['echo one two', 'three'], 15), ['echo one two three']);
});

test("Codex's command: from its $ line to the blank line after it", () => {
  const ask = readAsk(/** @type {any} */ ({ title: 'Allow?', context: [], choices: [], prompt: ['Would you like to run the following command?', '', '$ npm test', '  -- --watch', '', 'Reason: run the tests'] }));
  assert.deepEqual([ask.heading, ask.command, ask.description], ['Would you like to run the following command?', 'npm test\n  -- --watch', 'Reason: run the tests']);
});

test('any other prompt: its lines without rules or the question', () => {
  const ask = readAsk(/** @type {any} */ (readMenu(['─'.repeat(40), ' Edit file', ' a.js', '╌'.repeat(40), ' -old', ' +new', '╌'.repeat(40), ' Do you want to make this edit?', ' ❯ 1. Yes', '   2. No'])));
  assert.equal(ask.command, null);
  assert.deepEqual(ask.lines, ['Edit file', 'a.js', '-old', '+new']);
});

/**
 * A step's words as one line: `code`, [host], <file>.
 * @param {any} step
 */
const said = step => step.says.map(p => (p.kind === PART.code ? `\`${p.value}\`` : p.kind === PART.host ? `[${p.value}]` : p.kind === PART.file ? `<${p.value}>` : p.value)).join(' ');

test("the screenshot's command as steps: sets, writes a file, copies, then runs on the other computer", () => {
  const steps = /** @type {any[]} */ (commandSteps(COMMAND));
  assert.deepEqual(steps.map(said), [
    'Sets `S` to `C:/Users/milic/AppData/Local/Temp/claude/s/015035987070/scratchpad`',
    'Writes the file <$S/dbg4.mjs>',
    'Copies `$S/dbg4.mjs` to [optiplex] as `/tmp/fileicons-dbg4.mjs`',
    'On [optiplex] runs',
  ]);
  assert.equal(steps[1].body?.split('\n').length, 5);
  assert.equal(steps[3].after, STEP_AFTER.worked);
  const there = steps[3].nested;
  assert.deepEqual(there.map(said), ['Goes to `~/Development/termilly-fileicons`', 'Runs `node /tmp/fileicons-dbg4.mjs 2>&1`']);
  assert.equal(there[1].note, 'stops after 300 s; output through tail -8');
});

test('a delete is marked; || runs only when the step before failed', () => {
  const steps = /** @type {any[]} */ (commandSteps('rm -rf build || echo gone'));
  assert.equal(steps[0].deletes, true);
  assert.equal(said(steps[0]), 'Deletes `build`');
  assert.equal(steps[1].after, STEP_AFTER.failed);
});

test('PowerShell paths keep their backslashes; ; splits', () => {
  const steps = /** @type {any[]} */ (commandSteps('Remove-Item C:\\temp\\a.txt; Get-ChildItem', 'powershell'));
  assert.deepEqual(steps.map(said), ['Deletes `C:\\temp\\a.txt`', 'Runs `Get-ChildItem`']);
});

test("what can't be read with certainty gives no steps", () => {
  assert.equal(commandSteps("echo 'open"), null);
  assert.equal(commandSteps('(cd a && make)'), null);
  assert.equal(commandSteps("cat > a <<'EOF'\nnever ends"), null);
  assert.equal(commandSteps('&& ls'), null);
});

test('a plain command is one step, with its redirect and the variables set for it', () => {
  const steps = /** @type {any[]} */ (commandSteps('npm test > out.txt'));
  assert.deepEqual(steps.map(s => [said(s), s.note]), [['Runs `npm test > out.txt`', 'output to out.txt']]);
  assert.equal(said(/** @type {any[]} */ (commandSteps('CI=1 npm test'))[0]), 'Runs `CI=1 npm test`');
  assert.equal(said(/** @type {any[]} */ (commandSteps('ls | wc -l | sort'))[0]), 'Runs `ls`');
});
