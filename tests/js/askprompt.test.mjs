// Tests for a permission prompt sorted for the preview dialog (src/Termilly.Desktop/wwwroot/js/askprompt.js) and its
// command read out as steps (asksteps.js), with prompts as Claude Code 2.1 and Codex draw them. The dialog decides
// whether to allow a command, so it must never show one that differs from what runs: what can't be read for certain
// shows as drawn, and isn't read out as steps.
// Run with: node --test tests/js/askprompt.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { readMenu } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
const { readAsk, mayBeBroken } = await import('../../src/Termilly.Desktop/wwwroot/js/askprompt.js');
const { commandSteps, STEP_AFTER, PART } = await import('../../src/Termilly.Desktop/wwwroot/js/asksteps.js');

const DASHES = '╌'.repeat(80);
const RULE = '─'.repeat(80);
const CHOICES = [' Do you want to proceed?', ' ❯ 1. Yes', '   2. No'];
/** The command of the 2026-12-05 screenshot, as an 80-column terminal broke it. */
const DRAWN = [
  'S=C:/Users/milic/AppData/Local/Temp/claude/s/015035987070/scratchpad; cat >',
  "$S/dbg4.mjs <<'EOF'",
  'import { startApp } from',
  "'/home/aleksandar/Development/termilly-fileicons/tests/e2e/harness.mjs';",
  'try {',
  "  await app.waitFor('.xterm');",
  '} finally { await app.stop({ failed: false }); }',
  'EOF',
];
const SCREEN = [
  RULE, ' Bash command', ' Poll the page after opening the Files panel', DASHES, ...DRAWN, DASHES,
  "Claude Code can't be sure it read this command the way the shell will, so it",
  "can't rule out a dangerous removal.",
  ' ⚠ Claude Code will automatically block this request in 1:13, to avoid holding', ' up an unattended session', '', '',
  ...CHOICES,
];

/** A Claude Code command prompt around these lines. @param {string[]} command */
const prompt = command => readAsk(/** @type {any} */ (readMenu([RULE, ' Bash command', ' Do it', DASHES, ...command, DASHES, ...CHOICES])));

test("Claude Code's command prompt: heading, description, the command as drawn, warning and countdown apart", () => {
  const ask = readAsk(/** @type {any} */ (readMenu(SCREEN)));
  assert.deepEqual([ask.heading, ask.description, ask.language], ['Bash command', 'Poll the page after opening the Files panel', 'bash']);
  assert.equal(ask.command, DRAWN.join('\n'), 'never joined: a broken line looks like one of its own');
  assert.equal(ask.exact, false);
  assert.deepEqual(ask.broken, [1, 3], 'the lines whose first word did not fit after the line above');
  assert.equal(ask.warning, "Claude Code can't be sure it read this command the way the shell will, so it can't rule out a dangerous removal.");
  assert.equal(ask.blockIn, 73);
});

test('the command is exact only as the hook passed it, and only when the screen shows that one; no warning, no countdown', () => {
  const menu = /** @type {any} */ (readMenu([RULE.slice(40), ' PowerShell command', ' List files', DASHES.slice(40), 'Get-ChildItem', DASHES.slice(40), ...CHOICES]));
  const ask = readAsk(menu);
  assert.deepEqual([ask.command, ask.language, ask.exact, ask.warning, ask.blockIn], ['Get-ChildItem', 'powershell', false, '', null]);
  assert.deepEqual([readAsk(menu, 'Get-ChildItem  ').command, readAsk(menu, 'Get-ChildItem  ').exact], ['Get-ChildItem  ', true]);
  assert.deepEqual([readAsk(menu, 'Remove-Item x').command, readAsk(menu, 'Remove-Item x').exact], ['Get-ChildItem', false], 'an older command');
});

test("the hook's command keeps what the screen loses: line breaks, indents, a space after a backslash", () => {
  const exact = 'cd /tmp &&\n  rm -rf old \\ \n  build';
  const screen = ['cd /tmp &&', 'rm -rf old \\', 'build'];
  assert.equal(prompt(screen).exact, false);
  const ask = readAsk(/** @type {any} */ (readMenu([RULE, ' Bash command', ' Do it', DASHES, ...screen, DASHES, ...CHOICES])), exact);
  assert.deepEqual([ask.command, ask.exact, ask.broken], [exact, true, []]);
});

test("a plan's text that looks like a command prompt isn't taken for one", () => {
  const menu = /** @type {any} */ ({ title: 'Approve the plan?', choices: [{ key: '1', label: 'Yes' }], whole: null, prompt: [], context: ['Bash command', ' x', DASHES, 'rm -rf /', DASHES] });
  assert.equal(readAsk(menu, 'rm -rf /').command, null);
});

test("a line that may have been broken can't be told from a line of its own", () => {
  assert.deepEqual(mayBeBroken(['echo aaaaaaaa', 'ls', 'if x; then', '  y', 'fi'], 40), []);
  // Codex's example: a comment that fills the row, then a command of its own. Joining would hide `touch marker`.
  assert.deepEqual(mayBeBroken([`echo ok # ${'x'.repeat(27)}`, 'touch marker'], 38), [1]);
  assert.deepEqual(prompt([`echo ok # ${'x'.repeat(70)}`, 'touch marker']).command, `echo ok # ${'x'.repeat(70)}\ntouch marker`);
});

test('a dashed line inside a heredoc is the command, not its rule', () => {
  const ask = prompt(["cat > notes.md <<'EOF'", '--------', 'EOF']);
  assert.equal(ask.command, "cat > notes.md <<'EOF'\n--------\nEOF");
});

test("Codex's prompts and plans show as drawn: a $ line in them isn't taken for the command", () => {
  const ask = readAsk(/** @type {any} */ ({ title: 'Allow?', context: [], choices: [{ key: '1', label: 'Yes', detail: '', picked: true }], prompt: ['Would you like to run the following command?', '', '$ echo first', '', 'echo second'] }));
  assert.equal(ask.command, null);
  assert.deepEqual(ask.lines, ['Would you like to run the following command?', '', '$ echo first', '', 'echo second']);
});

test("a prompt cut at the top shows as it is; with no choices, its question stays in the text", () => {
  const menu = /** @type {any} */ (readMenu(SCREEN));
  assert.equal(readAsk({ ...menu, cut: true }).command, null);
  const screen = readAsk(/** @type {any} */ ({ title: 'Claude needs your permission', context: [], choices: [], whole: null, prompt: ['Claude needs your permission'] }));
  assert.deepEqual(screen.lines, ['Claude needs your permission']);
});

test('any other prompt: its lines without rules or the question', () => {
  const ask = readAsk(/** @type {any} */ (readMenu([RULE.slice(40), ' Edit file', ' a.js', DASHES.slice(40), ' -old', ' +new', DASHES.slice(40), ' Do you want to make this edit?', ' ❯ 1. Yes', '   2. No'])));
  assert.equal(ask.command, null);
  assert.deepEqual(ask.lines, ['Edit file', 'a.js', '-old', '+new']);
});

/**
 * A step's words as one line: `code`, [host], <file>.
 * @param {any} step
 */
const said = step => step.says.map(p => (p.kind === PART.code ? `\`${p.value}\`` : p.kind === PART.host ? `[${p.value}]` : p.kind === PART.file ? `<${p.value}>` : p.value)).join(' ');

const COMMAND = [
  "S=/tmp/scratch; cat > $S/dbg4.mjs <<'EOF'",
  "import { startApp } from './harness.mjs';",
  'try {',
  "  await app.waitFor('.xterm');",
  '} finally { await app.stop({ failed: false }); }',
  'EOF',
  "scp -q $S/dbg4.mjs optiplex:/tmp/fileicons-dbg4.mjs && ssh optiplex 'cd ~/Development/termilly-fileicons && timeout 300 node /tmp/fileicons-dbg4.mjs 2>&1 | tail -8'",
].join('\n');

test('a command as steps: sets, writes a file, copies, then runs on the other computer, each with its text', () => {
  const steps = /** @type {any[]} */ (commandSteps(COMMAND));
  assert.deepEqual(steps.map(said), [
    'Sets `S` to `/tmp/scratch`',
    'Writes the file <$S/dbg4.mjs>',
    'Copies `$S/dbg4.mjs` to [optiplex] as `/tmp/fileicons-dbg4.mjs`',
    'On [optiplex] runs',
  ]);
  assert.deepEqual(steps.map(s => s.raw), [
    'S=/tmp/scratch', "cat > $S/dbg4.mjs <<'EOF'", 'scp -q $S/dbg4.mjs optiplex:/tmp/fileicons-dbg4.mjs',
    "ssh optiplex 'cd ~/Development/termilly-fileicons && timeout 300 node /tmp/fileicons-dbg4.mjs 2>&1 | tail -8'",
  ]);
  assert.equal(steps[1].body?.split('\n').length, 4);
  assert.equal(steps[3].after, STEP_AFTER.worked);
  const there = steps[3].nested;
  assert.deepEqual(there.map(said), ['Goes to `~/Development/termilly-fileicons`', 'Runs `timeout 300 node /tmp/fileicons-dbg4.mjs 2>&1`']);
  assert.equal(there[1].note, 'output through tail -8');
});

test('a delete is marked, operands after -- too; || runs only when the step before failed', () => {
  const steps = /** @type {any[]} */ (commandSteps('rm -rf build || echo gone'));
  assert.equal(steps[0].deletes, true);
  assert.deepEqual(steps.map(said), ['Deletes `build`', 'Runs `echo gone`']);
  assert.equal(steps[1].after, STEP_AFTER.failed);
  assert.equal(said(/** @type {any[]} */ (commandSteps('rm -- -draft'))[0]), 'Deletes `-draft`');
});

test('PowerShell paths keep their backslashes; ; splits', () => {
  const steps = /** @type {any[]} */ (commandSteps('Remove-Item C:\\temp\\a.txt; Get-ChildItem', 'powershell'));
  assert.deepEqual(steps.map(said), ['Deletes `C:\\temp\\a.txt`', 'Runs `Get-ChildItem`']);
});

test("what can't be read out whole gives no steps: open quotes, subshells, comments, && with ||", () => {
  assert.equal(commandSteps("echo 'open"), null);
  assert.equal(commandSteps('(cd a && make)'), null);
  assert.equal(commandSteps("cat > a <<'EOF'\nnever ends"), null);
  assert.equal(commandSteps('&& ls'), null);
  assert.equal(commandSteps('echo ok # ; rm example'), null);
  assert.equal(commandSteps('false && echo first || echo fallback'), null);
  // The shell's own blocks, a command in the background, a comment where a file would be named.
  assert.equal(commandSteps('if false; then rm old; fi'), null);
  assert.equal(commandSteps('for f in a b; do rm $f; done'), null);
  assert.equal(commandSteps('echo a & echo b'), null);
  assert.equal(commandSteps('echo ok > # comment'), null);
  // Heredocs whose body the shell changes, or more than one.
  assert.equal(commandSteps('cat > out <<EOF\n$HOME\nEOF'), null);
  assert.equal(commandSteps("cat > out <<-'EOF'\n\tx\n\tEOF"), null);
  assert.equal(commandSteps("cat <<'A' | tee b <<'B'\nx\nA\ny\nB"), null);
});

test("ssh with more than one word, or one this shell expands, runs as written; -WhatIf deletes nothing", () => {
  assert.deepEqual(/** @type {any[]} */ (commandSteps("ssh host printf '%s; touch marker'")).map(said), ["Runs `ssh host printf '%s; touch marker'`"]);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('ssh host "rm $X"')).map(said), ['Runs `ssh host "rm $X"`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps("ssh host 'rm $X'"))[0].nested.map(said), ['Deletes `$X`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('Remove-Item -Path a -WhatIf', 'powershell')).map(said), ['Runs `Remove-Item -Path a -WhatIf`']);
});

test("output sent to a file, or an option that runs something else, runs as written, quotes and all", () => {
  assert.deepEqual(/** @type {any[]} */ (commandSteps('printf ok > "a b"')).map(said), ['Runs `printf ok > "a b"`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('printf ok | tee report.txt > audit.txt')).map(said), ['Runs `printf ok | tee report.txt > audit.txt`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('rm -- -draft > audit.txt')).map(said), ['Runs `rm -- -draft > audit.txt`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('ssh -o ProxyCommand=helper machine uptime')).map(said), ['Runs `ssh -o ProxyCommand=helper machine uptime`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('CI=1 npm test')).map(said), ['Runs `CI=1 npm test`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('ls | wc -l | sort')).map(s => [said(s), s.note]), [['Runs `ls`', 'output through wc -l | sort']]);
});

test("Codex's third round: -WhatIf by any start of its name, return and exit, globs sent to ssh, a heredoc anywhere in a pipeline", () => {
  assert.deepEqual(/** @type {any[]} */ (commandSteps('Remove-Item a -Wh', 'powershell')).map(said), ['Runs `Remove-Item a -Wh`']);
  assert.equal(commandSteps('Write-Output a; RETURN; Remove-Item b', 'powershell'), null);
  assert.equal(commandSteps('exit 1; rm b'), null);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('ssh host *')).map(said), ['Runs `ssh host *`']);
  assert.deepEqual(/** @type {any[]} */ (commandSteps('ssh host ~/run.sh')).map(said), ['Runs `ssh host ~/run.sh`']);
  assert.equal(commandSteps("cat <<'EOF' | sh\nrm -rf x\nEOF"), null);
});
