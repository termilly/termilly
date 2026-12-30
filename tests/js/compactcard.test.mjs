// Tests for the question an agent waits on, read off its screen (src/Termilly.Desktop/wwwroot/js/compactcard.js), with
// screens as Claude Code 2.1 and Codex 0.167 draw them: the question, what it's about, and its numbered choices.
// Run with: node --test tests/js/compactcard.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js).
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
const { readMenu, copilotMenu, menuKey, keyedByWhatShows, previewLines, cardHtml, stepPointedIn, PROMPT_START } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
const { questionMenu } = await import('../../src/Termilly.Desktop/wwwroot/js/compactaskmenu.js');

test('Copilot path access displays its single selected choice and keys it to the requested path', () => {
  const path = 'D:\\Development\\termilly';
  const rows = [
    ' ┃Path confirmation (1 remaining)', '', '╭────────────────╮',
    '│ Allow path access │', '│ ──────────────── │',
    '│ This action may read the following path outside the paths currently allowed for this session. │',
    '│ ╭────────────────╮ │', `│ │ ${path} │ │`, '│ ╰────────────────╯ │',
    '│ Read access covers this directory and its descendants: │',
    `│ │ ${path} │ │`, '│ Do you want to allow this? │', '',
    '│ ❯ 1. Yes │',
    '│ ↑/↓ to navigate · pgup/pgdn to scroll · enter to select · esc to cancel │',
    '╰────────────────╯', '',
  ];
  const menu = copilotMenu(rows);
  assert.equal(menu.title, 'Allow path access');
  assert.deepEqual(menu.choices, [{ key: '1', label: 'Yes', detail: '', picked: true }]);
  assert.ok(menu.context.includes(path));
  assert.notEqual(menuKey(menu), menuKey(copilotMenu(rows.map(row => row.replace(path, 'C:\\other')))));
  assert.equal(copilotMenu(rows.map(row => row.replace('❯ 1.', '1.'))), null);
  assert.equal(copilotMenu([...rows, '❯ ']), null);
  assert.equal(copilotMenu(['Other menu', '> 1. Yes', 'enter to select · esc to cancel']), null);
});

test('a Copilot dialog too tall to show whole says it takes no answer yet; paged to its end, it does', () => {
  const rows = more => [
    '╭────╮', '│ Allow path access │', '│ Check worktree and recent commits │', '│ │ D:/Development/termilly │ │',
    ...(more ? [`│ ↓ ${more} below · pgdn/space to view before approving │`] : ['│ │ D:/other │ │']),
    '│ Do you want to allow this? │', '│ ❯ 1. Yes │', '│   2. Yes, and remember these paths for this session │', '│   3. No (Esc) │',
    '│ ↑/↓ to navigate · pgup/pgdn to scroll · enter to select · esc to cancel │', '╰────╯',
  ];
  assert.equal(copilotMenu(rows('3 more lines'))?.blocked, true);
  assert.equal(copilotMenu(rows('1 more line'))?.blocked, true);
  assert.equal(copilotMenu(rows(''))?.blocked, undefined);
  assert.deepEqual(copilotMenu(rows('3 more lines'))?.choices.map(c => c.label), ['Yes', 'Yes, and remember these paths for this session', 'No (Esc)']);
});

test('Copilot keys arbitrary dialogs to their contents, independent of pointer movement', () => {
  const rows = [
    '╭────╮', '│ Inspect repository │', '│ Full-script review required │',
    '│ ╭────╮ │', '│ │ Get-ChildItem | Select-Object Name │ │', '│ ╰────╯ │',
    '│ Run this? │', '│ ❯ 1. Yes │', '│   2. No, and tell Copilot │',
    '│      what to do differently │', '│ ↑/↓ to navigate · enter to select · esc to cancel │', '╰────╯',
  ];
  const menu = copilotMenu(rows);
  assert.deepEqual(menu.context, ['Full-script review required', 'Get-ChildItem | Select-Object Name', 'Run this?']);
  assert.equal(menu.choices[1].detail, 'what to do differently');
  const move = rows.map(row => row.replace('❯ 1.', '  1.').replace('  2.', '❯ 2.'));
  assert.equal(menuKey(menu), menuKey(copilotMenu(move)));
  assert.notEqual(menuKey(menu), menuKey(copilotMenu(move.map(row => row.replace('Name', 'Mode')))));
  assert.equal(copilotMenu(rows.slice(1)), null);
  assert.equal(copilotMenu(rows.slice(0, -1)), null);
  assert.equal(copilotMenu(rows.map(row => row.replace('2.', '3.'))), null);
});

test('a Claude Code permission prompt: its question, the command, and its three choices', () => {
  const menu = readMenu([
    '> Run the shell command: git init',
    '',
    '● PowerShell(git init)',
    '  ⎿  Waiting…',
    '',
    '─────────────────────────────────────────────────────',
    ' PowerShell command',
    ' Initialize a git repository',
    '╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌',
    ' git init',
    '╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌',
    ' This command requires approval',
    '',
    ' Do you want to proceed?',
    ' > 1. Yes',
    '   2. Yes, and don’t ask again for: git init *',
    '   3. No',
    '',
    ' Esc to cancel · Tab to amend',
  ]);
  assert.ok(menu?.whole);
  assert.deepEqual({ ...menu, whole: undefined, start: undefined, prompt: undefined, shortened: undefined }, {
    start: undefined,
    whole: undefined,
    prompt: undefined,
    shortened: undefined,
    title: 'Do you want to proceed?',
    context: ['PowerShell command', 'Initialize a git repository', 'git init', 'This command requires approval'],
    choices: [
      { key: '1', label: 'Yes', detail: '', picked: true },
      { key: '2', label: 'Yes, and don’t ask again for: git init *', detail: '', picked: false },
      { key: '3', label: 'No', detail: '', picked: false },
    ],
  });
});

test('a Codex approval: the conversation above its gap is left out, and a wrapped choice keeps its words', () => {
  const menu = readMenu([
    '• Ran git init',
    '  └ C:/Users/x/repo',
    ' ',
    ' ',
    '  Would you like to run the following command?',
    ' ',
    '  Environment: local',
    ' ',
    '  Reason: May I allow git init to create the',
    '  repository metadata in this directory?',
    '› 1. Yes, proceed (y)',
    '  2. Yes, and don\'t ask again for commands that start',
    '     with `git init` (p)',
    '  3. No, and tell Codex what to do differently (esc)',
    '  Press enter to confirm or esc to cancel',
  ]);
  assert.equal(menu?.title, 'Would you like to run the following command?');
  assert.deepEqual(menu?.context, ['Environment: local', 'Reason: May I allow git init to create the', 'repository metadata in this directory?']);
  assert.deepEqual(menu?.choices.map(c => [c.key, c.label, c.detail]), [
    ['1', 'Yes, proceed (y)', ''],
    ['2', 'Yes, and don\'t ask again for commands that start', 'with `git init` (p)'],
    ['3', 'No, and tell Codex what to do differently (esc)', ''],
  ]);
});

test('a Claude Code question: a scrolled list with a gap, descriptions under the choices, and a choice under a rule', () => {
  const menu = readMenu([
    '> Use the AskUserQuestion tool to ask me whether I prefer tabs or spaces',
    '────────────────────────────────────────────────────────────',
    ' [ ] Indentation',
    '',
    'Do you prefer tabs or spaces for indentation?',
    '',
    '> 1. Tabs',
    '     Indent with tab characters.',
    '↓ 2. Spaces',
    '     Indent with space characters.',
    '────────────────────────────────────────────────────────────',
    '  4. Chat about this',
    '',
    'Enter to select · ↑/↓ to navigate · Esc to cancel',
  ]);
  assert.equal(menu?.title, 'Do you prefer tabs or spaces for indentation?');
  assert.deepEqual(menu?.context, ['[ ] Indentation']);
  assert.deepEqual(menu?.choices, [
    { key: '1', label: 'Tabs', detail: 'Indent with tab characters.', picked: true },
    { key: '2', label: 'Spaces', detail: 'Indent with space characters.', picked: false },
    { key: '4', label: 'Chat about this', detail: '', picked: false },
  ]);
});

test('a question right under a command, which is drawn in a box: the question still stands apart', () => {
  const menu = readMenu([
    '────────────────────────────────────────────',
    ' Bash command',
    ' Append Done. to hello.txt and show result',
    '╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌',
    ' │ cd "C:/repo" && printf x >> hello.txt |',
    ' │ cat hello.txt',
    '╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌',
    ' Do you want to proceed?',
    ' > 1. Yes',
    '   4. No',
  ]);
  assert.equal(menu?.title, 'Do you want to proceed?');
  assert.deepEqual(menu?.context, ['Bash command', 'Append Done. to hello.txt and show result', 'cd "C:/repo" && printf x >> hello.txt |', 'cat hello.txt']);
});

test('no menu: a numbered list in the conversation is not one unless it starts at 1 and has a second choice', () => {
  assert.equal(readMenu(['Steps:', '  3. Build', '  4. Test']), null);
  // A list in the agent's words: numbered from 1, but with no pointer on a choice.
  assert.equal(readMenu(['Next steps:', '  1. Build', '  2. Test']), null);
  assert.equal(readMenu(['Only:', '> 1. One thing']), null);
  assert.equal(readMenu(['> ', '  ctx 5%']), null);
});

test('a menu keeps its key while the pointer moves, and another question gets another key', () => {
  const at = pointer => readMenu(['──────────', 'Do you want to proceed?', `${pointer === 1 ? '>' : ' '} 1. Yes`, `${pointer === 2 ? '>' : ' '} 2. No`]);
  const other = readMenu(['──────────', 'Do you want to make this edit?', '> 1. Yes', '  2. No']);
  assert.equal(menuKey(at(1)), menuKey(at(2)));
  assert.notEqual(menuKey(at(1)), menuKey(other));
  const menu = /** @type {any} */ (at(1));
  assert.notEqual(menuKey({ ...menu, asked: 1 }), menuKey({ ...menu, asked: 2 }), 'the next question that says the same');
  assert.equal(menuKey({ ...menu, asked: 1 }), menuKey({ ...at(2), asked: 1 }));
});

test('a menu keeps its key while Claude Code counts down to blocking it (auto mode), so a Preview open meanwhile still answers', () => {
  const at = time => readMenu(['──────────', ' Bash command', ' rm -rf build', '',
    ` ⚠ Claude Code will automatically block this request in ${time}, to avoid holding`, ' up an unattended session', '',
    'Do you want to proceed?', '> 1. Yes', '  2. No']);
  assert.equal(menuKey(/** @type {any} */ (at('1:13'))), menuKey(/** @type {any} */ (at('1:12'))));
  assert.equal(menuKey(/** @type {any} */ (keyedByWhatShows({ .../** @type {any} */ (at('0:59')), whole: null }, ['Bash', null]))),
    menuKey(/** @type {any} */ (keyedByWhatShows({ .../** @type {any} */ (at('0:58')), whole: null }, ['Bash', null]))), 'a prompt cut at the top too');
  const other = readMenu(['──────────', ' Bash command', ' rm -rf dist', '', 'Do you want to proceed?', '> 1. Yes', '  2. No']);
  assert.notEqual(menuKey(/** @type {any} */ (at('1:13'))), menuKey(/** @type {any} */ (other)));
});

test('a menu is known by all its prompt says, not only the lines the card shows; one whose start is off the screen has no key', () => {
  const prompt = command => ['────────────────────', 'Bash command', command, ...Array.from({ length: 13 }, (_, i) => `# line ${i}`), '', 'Do you want to proceed?', '> 1. Yes', '  2. No'];
  assert.notEqual(menuKey(readMenu(prompt('rm -rf a'))), menuKey(readMenu(prompt('rm -rf b'))));
  assert.equal(menuKey(readMenu(prompt('rm -rf a').slice(1))), '');
});

test('a prompt taller than the screen is read whole from the scrollback above it, with the same key as on a tall screen', () => {
  const prompt = ['> earlier', '', '────────────────────', ' Bash command', '', '   rm -rf a', ...Array.from({ length: 13 }, (_, i) => `   # line ${i}`), '', ' Do you want to proceed?', ' > 1. Yes', '   2. No'];
  const screenTop = 6;
  const deeper = readMenu(prompt, { screenTop });
  assert.equal(menuKey(deeper), menuKey(readMenu(prompt.slice(2))));
  assert.equal(deeper?.start, -1);
  assert.deepEqual(deeper?.prompt?.slice(0, 3), ['Bash command', '', '  rm -rf a']);
  assert.equal(deeper?.prompt?.at(-1), 'Do you want to proceed?');
});

test('choices only in the scrollback are not a menu on the screen', () => {
  assert.equal(readMenu(['──────────', 'Do you want to proceed?', '> 1. Yes', '  2. No', 'Done.', '> '], { screenTop: 4 }), null);
});

test('a menu whose first choices scrolled above a short screen is still read, with all its choices', () => {
  const menu = readMenu(['──────────', 'Do you want to proceed?', '> 1. Yes', '  2. No', '', 'Esc to cancel'], { screenTop: 3 });
  assert.deepEqual(menu?.choices.map(c => [c.key, c.picked]), [['1', true], ['2', false]]);
  assert.notEqual(menuKey(/** @type {any} */ (menu)), '');
});

const COMMAND_TITLE = 'Would you like to run the following command?';

test('a Codex approval starts at its title: blank lines and questions inside its command are not its start', () => {
  const rows = ['• Ran ls', '', '', `  ${COMMAND_TITLE}`, '', '  $ cat <<EOF', '  one', '', '', '  is this two?', '  EOF', '› 1. Yes', '  2. No'];
  const menu = readMenu(rows, { startsAt: PROMPT_START.gap });
  assert.equal(menu?.prompt?.[0], COMMAND_TITLE);
  // The card says the same: its title is the approval's, what it's about the rest.
  assert.equal(menu?.title, COMMAND_TITLE);
  assert.deepEqual(menu?.context, ['$ cat <<EOF', 'one', 'is this two?', 'EOF']);
  // An indented question in the conversation above isn't one either: the search stops at its margin.
  const above = ['• Ran ls', '  Prior output?', '', '', `  ${COMMAND_TITLE}`, '', '  $ ls', '› 1. Yes', '  2. No'];
  assert.equal(readMenu(above, { startsAt: PROMPT_START.gap })?.prompt?.[0], COMMAND_TITLE);
});

test('a wrapped Codex title is read across its rows, also at the top of what was read', () => {
  const rows = ['  Do you want to approve network access to', '  "example.com"?', '', '  $ curl example.com', '› 1. Yes', '  2. No'];
  const menu = readMenu(rows, { startsAt: PROMPT_START.gap });
  assert.equal(menu?.title, 'Do you want to approve network access to "example.com"?');
  assert.notEqual(menu?.whole, null);
});

test('a Codex approval whose title is not in the lines read has no known start, so the scrollback is read', () => {
  const tail = ['  $ cat <<EOF', '  one', '', '', '  is this two?', '  EOF', '› 1. Yes', '  2. No'];
  assert.equal(readMenu(tail, { startsAt: PROMPT_START.gap })?.whole, null);
  const whole = readMenu([`  ${COMMAND_TITLE}`, '', ...tail], { startsAt: PROMPT_START.gap, screenTop: 2 });
  assert.equal(whole?.prompt?.[0], COMMAND_TITLE);
  // Half a wrapped title (its start evicted) is no evidence: still not known.
  assert.equal(readMenu(['  "example.com"?', '', ...tail], { startsAt: PROMPT_START.gap })?.whole, null);
  // Nor a line of the command that only looks like one, nor two titles that can't be told apart.
  assert.equal(readMenu(['  $ ask', '', '  Allow another change?', '', ...tail], { startsAt: PROMPT_START.gap })?.whole, null);
  assert.equal(readMenu([`  ${COMMAND_TITLE}`, '', `  ${COMMAND_TITLE}`, '', ...tail], { startsAt: PROMPT_START.gap })?.whole, null);
});

test('a prompt Codex drew with lines left out says so in its preview', () => {
  const menu = readMenu([`  ${COMMAND_TITLE}`, '', '  $ cat <<EOF', '  [… 12 lines] ctrl+a view all', '  EOF', '› 1. Yes', '  2. No'], { startsAt: PROMPT_START.gap });
  assert.equal(menu?.shortened, true);
  assert.equal(previewLines(/** @type {any} */ (menu))[0], '(The agent left lines out of this prompt. Its terminal can show them all.)');
});

test('a prompt cut off at the top is known by what shows and what the agent said it is about, and gets its buttons', () => {
  const prompt = command => ['Bash command', command, ...Array.from({ length: 13 }, (_, i) => `# line ${i}`), '', 'Do you want to proceed?', '> 1. Yes', '  2. No'];
  const cut = readMenu(prompt('rm -rf a').slice(1));
  assert.ok(cut);
  const keyed = keyedByWhatShows(cut, ['Bash', 'rm -rf a']);
  assert.notEqual(menuKey(keyed), '');
  assert.notEqual(menuKey(keyed), menuKey(keyedByWhatShows(cut, ['Bash', 'rm -rf b'])));
  assert.notEqual(menuKey(keyed), menuKey(keyedByWhatShows(cut, ['Bash', 'rm -rf a', 2])), 'the next question that looks the same');
  assert.match(cardHtml(keyed, 'Claude', { open: 'o', preview: 'p' }), /data-choice="1"/);
  assert.equal(previewLines(keyed)[0], '(The start of this prompt could not be found.)');
  const whole = readMenu(['──────────', ...prompt('rm -rf a')]);
  assert.ok(whole);
  assert.equal(keyedByWhatShows(whole, ['x']), whole);
  assert.equal(previewLines(whole)[0], 'Bash command');
});

test('up the scrollback, a Codex prompt starts at its title, not at a rule further up in the conversation', () => {
  const rows = ['──────────', 'an earlier answer', '', '', '  Would you like to run the following command?', '', ...Array.from({ length: 20 }, (_, i) => `  $ step ${i}`), '› 1. Yes', '  2. No'];
  const codex = readMenu(rows, { screenTop: 10, startsAt: PROMPT_START.gap });
  assert.equal(codex?.prompt?.[0], 'Would you like to run the following command?');
  assert.equal(readMenu(rows, { screenTop: 10, startsAt: PROMPT_START.rule })?.prompt?.[0], 'an earlier answer');
});

test('the preview has all the prompt says; a question without one has its title and what it is about', () => {
  const menu = readMenu(['──────────', ...Array.from({ length: 20 }, (_, i) => `  line ${i}`), '', '  Do you want to proceed?', '  > 1. Yes', '    2. No']);
  assert.equal(menu?.context.length, 12);
  assert.equal(previewLines(/** @type {any} */ (menu)).length, 22);
  assert.deepEqual(previewLines({ title: 'Ready?', context: ['# Plan', '', 'Step'], choices: [] }), ['Ready?', '', '# Plan', '', 'Step']);
  assert.match(cardHtml(/** @type {any} */ (menu), 'Claude', { open: 'o', preview: 'p' }), /class="p"[^>]*>Preview</);
});

test("a permission whose prompt wasn't read off the screen gets Allow and Deny, as the notification center has", () => {
  const classes = { open: 'o', preview: 'p', allow: 'a', deny: 'd' };
  const html = cardHtml(null, 'Claude', classes, '<button class="all">All</button>', true);
  assert.match(html, /<button class="cv-choice a">Allow<\/button><button class="all">All<\/button><button class="cv-choice d">Deny<\/button><button class="o">Open terminal<\/button>/);
  // Not a permission: as it was.
  assert.equal(cardHtml(null, 'Claude', classes), '<div class="cv-card"><div class="cv-question">Claude needs you</div><div class="cv-choices"><button class="o">Open terminal</button></div></div>');
});

test('blank lines inside a command do not end the prompt where a rule starts it', () => {
  const prompt = command => ['─'.repeat(20), 'Bash command', command, '', '', 'echo done', '', 'Do you want to proceed?', '> 1. Yes', '  2. No'];
  assert.notEqual(menuKey(readMenu(prompt('rm -rf a'))), menuKey(readMenu(prompt('rm -rf b'))));
});

test('a prompt with its question above a gap still says what it asks: the nearest paragraph above', () => {
  const menu = readMenu([
    '• Checking the To do list.',
    ' ',
    '  Allow the termilly MCP server to run tool "list_tasks"?',
    ' ',
    ' ',
    '› 1. Allow',
    '  2. Allow for this session',
    '  3. Cancel',
  ]);
  assert.equal(menu?.title, 'Allow the termilly MCP server to run tool "list_tasks"?');
  assert.deepEqual(menu?.choices.map(c => c.label), ['Allow', 'Allow for this session', 'Cancel']);
});

test('the countdown keeps the key steady when the terminal wraps its time onto the next line', () => {
  const at = time => readMenu(['──────────', ' Bash command', ' rm -rf build', '',
    ' ⚠ Claude Code will automatically block this request in', ` ${time}, to avoid holding up an unattended session`, '',
    'Do you want to proceed?', '> 1. Yes', '  2. No']);
  assert.equal(menuKey(/** @type {any} */ (at('1:13'))), menuKey(/** @type {any} */ (at('1:12'))));
});

// As Claude Code 2.1.358 draws it, before and after a key was pressed in its terminal.
test('a choice picked in a Preview still answers after Claude Code dropped its countdown (any key in the terminal ends it)', async () => {
  const { stillAsks } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
  const prompt = (/** @type {string[]} */ countdown, { command = 'rm -f "$O"/*', pointer = 1 } = {}) => /** @type {any} */ ({ ...readMenu([
    '────────────────────', ' Bash command', ' Clean up', '', '╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌', ` │ ${command}`, '╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌', '',
    ' │ Dangerous rm operation on possibly-empty variable path', ...countdown, '', ' Do you want to proceed?',
    ` ${pointer === 1 ? '❯' : ' '} 1. Yes`, ` ${pointer === 2 ? '❯' : ' '} 2. No`]), asked: 1 });
  const wide = prompt([' ⚠ Claude Code will automatically block this request in 0:45, to avoid holding up an unattended session', '']);
  const narrow = prompt([' ⚠ Claude Code will automatically', ' block this request in 0:45, to', ' avoid holding up an unattended', ' session', '']);
  const ended = prompt([], { pointer: 2 });
  for (const opened of [wide, narrow]) {
    assert.ok(stillAsks(ended, opened, '1'));
    assert.equal(menuKey(ended), menuKey(opened), 'its card too');
  }
  const cut = (/** @type {any} */ menu) => keyedByWhatShows({ ...menu, whole: null }, ['Bash', null]);
  assert.equal(menuKey(cut(ended)), menuKey(cut(narrow)), 'a prompt cut at the top too');
  assert.ok(!stillAsks(prompt([], { command: 'rm -rf /' }), wide, '1'), 'another command is another question');
  const says = (/** @type {string} */ more) => prompt([` ⚠ Claude Code will automatically block this request in 0:45${more}`, '']);
  assert.ok(!stillAsks(ended, says(' and then run something else'), '1'), 'only Claude Code\'s own words are left out');
  assert.ok(!stillAsks(ended, says(''), '1'), 'and only all of them');
});

test('a choice picked in a Preview opened while the agent still drew its menu answers the same question, not another', async () => {
  const { stillAsks } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
  const menu = (/** @type {string[]} */ choices, asked = 1) => /** @type {any} */ ({ ...readMenu(['──────────', 'Do you want to proceed?',
    ...choices.map((c, i) => `${i ? ' ' : '>'} ${i + 1}. ${c}`)]), asked });
  const drawing = menu(['Yes', 'Yes, and always allow', 'Yes, and switch to auto mode']);
  const drawn = menu(['Yes', 'Yes, and always allow', 'Yes, and switch to auto mode', 'No']);
  assert.ok(stillAsks(drawn, drawing, '1'), 'the rest of its choices drawn since');
  assert.ok(stillAsks(drawn, drawn, '4'), 'the very menu');
  assert.ok(!stillAsks(menu(['Yes', 'No'], 2), drawing, '1'), 'the next question, though Yes is 1 there too');
  assert.ok(!stillAsks(menu(['No', 'Yes']), drawing, '1'), 'its 1 says something else now');
  assert.ok(!stillAsks(drawn, drawing, '4'), 'a choice the Preview didn\'t show');
  assert.ok(!stillAsks(null, drawing, '1'), 'no question any more');
});

test('a command that itself says "request in" and a time is another question when that time differs', () => {
  const asks = time => readMenu(['──────────', ' Bash command', ` echo "retry the request in ${time}"`, '',
    'Do you want to proceed?', '> 1. Yes', '  2. No']);
  assert.notEqual(menuKey(/** @type {any} */ (asks('1:13'))), menuKey(/** @type {any} */ (asks('1:12'))));
});

test('a Preview\'s choice doesn\'t answer the next question of the same call, though its choices read the same', async () => {
  const { stillAsks } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
  const question = (/** @type {string} */ title, /** @type {string[]} */ choices) => /** @type {any} */ ({ ...readMenu(['──────────',
    title, ...choices.map((c, i) => `${i ? ' ' : '>'} ${i + 1}. ${c}`)]), asked: 1 });
  const first = question('Which database?', ['Yes', 'No']);
  assert.ok(!stillAsks(question('Run the migrations?', ['Yes', 'No', 'Type something']), first, '1'));
});

// Claude Code 2.1.345 draws a row of its own under a question's choices where the user types an answer.
const TYPED_ANSWER_SCREEN = [
  '────────────────────────────────────────────────────────────',
  ' [ ] Indentation',
  '',
  '  Do you prefer tabs or spaces for indentation?',
  '  > 1. Tabs',
  '       Indent with tab characters.',
  '    2. Spaces',
  '       Indent with space characters.',
  '    3. Type something else',
  '',
  '  ↑/↓ to navigate · enter to select · esc to cancel',
];

test('a question\'s "Type something else" row is where an answer is typed, not a choice', () => {
  const menu = readMenu(TYPED_ANSWER_SCREEN);
  assert.deepEqual(menu?.choices.map(c => c.label), ['Tabs', 'Spaces']);
  assert.equal(menu?.typed, '3');
});

test('a question from the session file: its typed answer comes after its choices, with several picks too', () => {
  const options = [{ label: 'Tabs', description: null }, { label: 'Spaces', description: null }];
  assert.equal(questionMenu({ question: 'Tabs or spaces?', header: null, multi: false, options }).typed, '3');
  assert.equal(questionMenu({ question: 'Which ones?', header: null, multi: true, options }).typed, '3');
});

test('the card has a box for a typed answer, with the key that starts it', () => {
  const html = cardHtml(/** @type {any} */ (readMenu(TYPED_ANSWER_SCREEN)), 'Claude', { open: 'o', preview: 'p' });
  assert.match(html, /<kbd>3<\/kbd><input class="cv-typed-input"[^>]*data-typed="3"[^>]*placeholder="Type something else"/);
  assert.doesNotMatch(html, /data-choice="3"/);
});

test('a menu without a typed answer has no box', () => {
  const menu = readMenu(['Run it?', '', '> 1. Yes', '  2. No', '', 'Esc to cancel']);
  assert.equal(menu?.typed, undefined);
  assert.doesNotMatch(cardHtml(/** @type {any} */ (menu), 'Claude', { open: 'o', preview: 'p' }), /cv-typed/);
});

test('a choice that only starts like the typed-answer row stays a choice', () => {
  const menu = readMenu(['Which way?', '', '> 1. Type something manually', '  2. Pick from a list', '', 'Esc to cancel']);
  assert.deepEqual(menu?.choices.map(c => c.key), ['1', '2']);
  assert.equal(menu?.typed, undefined);
});

test('Enter in the typed-answer box is the box\'s, not a dialog\'s (the notification center\'s Preview shows it too)', () => {
  const html = cardHtml(/** @type {any} */ (readMenu(TYPED_ANSWER_SCREEN)), 'Claude', { open: 'o', preview: 'p' });
  assert.match(html, /<div class="cv-typed" data-no-enter>/);
});

// A question with several picks, as Claude Code 2.1.339 draws it: a box per choice, then a row that goes on to the
// next question ("Next") or, for its only question, sends the answers ("Submit").
const MULTI_SCREEN = [
  '───────────────────────────────────────────────────────────────',
  '  Ask  Which text ✔   When   Since when   Submit',
  '  In the Chat view, which text gets dimmer while you type?',
  '  ❯ 1. [✔] Prompt box text',
  '           The text you are typing in the input box',
  '    2. [ ] Chat above',
  '           The messages already shown above the prompt box',
  '    3. [ ] Whole terminal',
  '           Everything on screen',
  '    4. [ ] Type something else',
  '       Next',
  '  ←/→ to switch · Space to toggle · Esc to cancel',
];

test('a question with several picks: boxes ticked or not, its Next row, its row for a typed answer', async () => {
  const menu = readMenu(MULTI_SCREEN);
  assert.equal(menu?.multi, true);
  assert.deepEqual(menu?.choices.map(c => [c.key, c.label, c.detail, c.checked]), [
    ['1', 'Prompt box text', 'The text you are typing in the input box', true],
    ['2', 'Chat above', 'The messages already shown above the prompt box', false],
    ['3', 'Whole terminal', 'Everything on screen', false],
  ]);
  assert.equal(menu?.step, 'Next');
  assert.equal(menu?.typed, '4');
  assert.equal(menu?.typedChecked, false);
});

test('ticking a box makes it another menu, so a card drawn before it can\'t press its keys', () => {
  const ticked = MULTI_SCREEN.map(row => row.replace('2. [ ]', '2. [✔]'));
  assert.notEqual(menuKey(/** @type {any} */ (readMenu(ticked))), menuKey(/** @type {any} */ (readMenu(MULTI_SCREEN))));
});

test('the only question with several picks: its Submit row, with the pointer on it', () => {
  const menu = readMenu([
    '───────────────────────────────────────────────────────────────',
    '  Ask · Fruits',
    '  Which fruits do you like?',
    '    1. [ ] Apple',
    '    2. [✔] Pear',
    '    3. [ ] Plum',
    '    4. [ ] Type something else',
    '  ❯    Submit',
    '  ↑/↓ to navigate · Enter to confirm · Esc to cancel',
  ]);
  assert.deepEqual(menu?.choices.map(c => c.checked), [false, true, false]);
  assert.equal(menu?.step, 'Submit');
  assert.equal(menu?.stepPointed, true);
});

test('the card for several picks: ticked boxes, and a button for the Next row', () => {
  const html = cardHtml(/** @type {any} */ (readMenu(MULTI_SCREEN)), 'Claude', { open: 'o', preview: 'p' });
  assert.match(html, /class="cv-choice picked checked"[^>]*aria-pressed="true"[^>]*data-choice="1"/);
  assert.match(html, /class="cv-choice"[^>]*aria-pressed="false"[^>]*data-choice="2"/);
  assert.match(html, /<button class="cv-choice cv-step" data-step>Next<\/button>/);
  assert.doesNotMatch(html, /data-choice="4"/);
  assert.match(html, /data-typed="4"/);
});

test('a single pick question\'s card is as before: no boxes, no step', () => {
  const html = cardHtml(/** @type {any} */ (readMenu(TYPED_ANSWER_SCREEN)), 'Claude', { open: 'o', preview: 'p' });
  assert.doesNotMatch(html, /aria-pressed|data-step/);
});

test('a pick answers the question unless it only ticks a box', async () => {
  const { picksAnswer } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
  assert.equal(picksAnswer(/** @type {any} */ (readMenu(MULTI_SCREEN))), false);
  assert.equal(picksAnswer(/** @type {any} */ (readMenu(TYPED_ANSWER_SCREEN))), true);
});

test('a box ticked changes the key of a question whose start is off the screen too', () => {
  const cut = (/** @type {string[]} */ rows) => menuKey(keyedByWhatShows(/** @type {any} */ ({ ...readMenu(rows), whole: null }), ['AskUserQuestion']));
  assert.notEqual(cut(MULTI_SCREEN.map(row => row.replace('2. [ ]', '2. [✔]'))), cut(MULTI_SCREEN));
});

test('a Preview\'s choice doesn\'t press a box ticked or not since it opened', async () => {
  const { stillAsks } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcard.js');
  const opened = /** @type {any} */ ({ ...readMenu(MULTI_SCREEN), asked: 1 });
  const now = /** @type {any} */ ({ ...readMenu(MULTI_SCREEN.map(row => row.replace('2. [ ]', '2. [✔]'))), asked: 1 });
  assert.ok(!stillAsks(now, opened, '2'));
  assert.ok(stillAsks(now, opened, '3'));
});

test('the pointer on Next or Submit is found where the rest of the question has scrolled out of a short terminal', () => {
  assert.ok(stepPointedIn(['           The text you are typing in the input box', '  ❯    Next', ' ↑ 5 more lines']));
  assert.ok(stepPointedIn(['│ ❯    Submit │']));
  assert.ok(!stepPointedIn(['       Next', '  ❯ 1. [ ] Apple']));
  assert.ok(!stepPointedIn(['❯ Next steps for the build']));
});

test('the card\'s Next is lit with the pointer on it, and its typed box holds the words already in the row', () => {
  const menu = /** @type {any} */ ({ ...readMenu(MULTI_SCREEN), stepPointed: true, typedText: 'Fig "ripe"', typedChecked: true });
  const html = cardHtml(menu, 'Claude', { open: 'o', preview: 'p' });
  assert.match(html, /<button class="cv-choice cv-step picked" data-step>Next<\/button>/);
  assert.match(html, /<div class="cv-typed checked"[^>]*><kbd>4<\/kbd><input [^>]*value="Fig &quot;ripe&quot;"/);
});

test('a Copilot choice wrapped onto a row of its own, at the choices\' indent, is still that choice', () => {
  const rows = [
    '╭────╮', '│ Run JavaScript and repository quality checks │', '│ ──────── │',
    '│ ╭────╮ │', '│ │ npm run check │ │', '│ ╰────╯ │', '│ │',
    '│ Do you want to run this command? │', '│ │',
    '│ ❯ 1. Yes │', '│   2. Yes, and don\'t ask again for `npm run` in this repo │', '│   (D:\\Development\\termilly) │',
    '│   3. No, and tell Copilot what to do differently (Esc to stop) │', '│ │',
    '│ ↑/↓ to navigate · enter to select · esc to cancel │', '╰────╯',
  ];
  const menu = copilotMenu(rows);
  assert.deepEqual(menu?.choices.map(c => c.label), [
    'Yes', 'Yes, and don\'t ask again for `npm run` in this repo (D:\\Development\\termilly)',
    'No, and tell Copilot what to do differently (Esc to stop)',
  ]);
  assert.deepEqual(menu?.context, ['npm run check', 'Do you want to run this command?']);
});

test('in a narrow terminal a Copilot title wrapped over rows is whole, up to the rule under it', () => {
  const rows = ['╭────╮', '│ Run JavaScript and repository quality │', '│ checks │', '│ ──────────── │', '│ │',
    '│ ╭────╮ │', '│ │ npm run check │ │', '│ ╰────╯ │', '│ Do you want to run this command? │',
    '│ ❯ 1. Yes │', '│   2. Yes, and don\'t ask again for │', '│   `npm run` in this repo │',
    '│   3. No, and tell Copilot what to do │', '│   differently (Esc to stop) │',
    '│ ↑/↓ to navigate · enter to select · │', '│ esc to cancel │', '╰────╯'];
  const menu = copilotMenu(rows);
  assert.equal(menu?.title, 'Run JavaScript and repository quality checks');
  assert.deepEqual(menu?.context, ['npm run check', 'Do you want to run this command?']);
  assert.equal(menu?.choices[1].label, 'Yes, and don\'t ask again for `npm run` in this repo');
});
