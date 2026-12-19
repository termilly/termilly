// Tests for printedline.js (src/Termilly.Desktop/wwwroot/js/printedline.js): search's jump from a line a terminal
// printed to the same line in an agent's view. Run with: node --test tests/js/printedline.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { printedText, sameLine, pickSame, isCopy } from '../../src/Termilly.Desktop/wwwroot/js/printedline.js';

test('a step\'s line says what the view shows of it: its argument', () => {
  assert.equal(printedText('● Write(D:\\site\\work-window\\_make.mjs)'), 'd:/site/work-window/_make.mjs');
  assert.equal(printedText('● Bash(cd D:/x && node _make.mjs)'), 'cd d:/x && node _make.mjs');
  assert.ok(sameLine('D:\\site\\work-window\\_make.mjs', printedText('● Write(D:\\site\\work-window\\_make.mjs)')));
  assert.equal(printedText('Read the file (twice)'), 'read the file (twice)', 'words with brackets are not a step');
  assert.ok(sameLine('Write tests/js/typingpause.test.mjs', printedText('● Write(tests\\js\\typingpause.test.mjs)')), 'a path\'s slashes either way');
});

test('an agent screen\'s marks before a line are not part of what it says', () => {
  assert.equal(printedText('  ⎿  Wrote 103 lines to page.css'), 'wrote 103 lines to page.css');
  assert.equal(printedText('…ermilly-site\\research\\work-window'), 'ermilly-site/research/work-window');
  assert.equal(printedText('- Terminals: open ones by name'), 'terminals: open ones by name');
  assert.equal(printedText('2. Add value menu'), 'add value menu');
  assert.equal(printedText('  some   wrapped    words  '), 'some wrapped words');
});

test('a line is in a view\'s line when its words are, however the view wraps them', () => {
  assert.ok(sameLine('Terminals: open ones by name and by any line in their output, including older output', printedText('- Terminals: open ones by name and')));
  assert.ok(!sameLine('Your history finds 43 matches for "work-window"', printedText('● Write(D:\\site\\work-window\\_make.mjs)')));
  assert.ok(!sameLine('I wrote "work-window" somewhere', printedText('⎿  Wrote 103 lines to D:\\site\\work-window\\page.css')));
});

test('a line is matched as whole words, not inside a longer one', () => {
  assert.ok(!sameLine('rebuilding it now', printedText('build')));
  assert.ok(sameLine('the build passed', printedText('build')));
  assert.ok(sameLine('(build)', printedText('build')));
});

test('copies of a line after it count only when they say the same, not more', () => {
  assert.ok(isCopy(printedText('● build ok'), printedText('build ok')));
  assert.ok(!isCopy(printedText('build ok, 3 warnings'), printedText('build ok')));
});

test('too little of a line to tell it apart matches nothing', () => {
  assert.ok(!sameLine('anything at all', ''));
  assert.ok(!sameLine('a b c', printedText('│ ')));
});

test('the view line picked is the same one counted from the newest: newer copies of it in the terminal skip as many', () => {
  const view = ['old: build ok', 'mid: build ok', 'new: build ok'];
  assert.equal(pickSame(view, 'build ok', 0), 'new: build ok');
  assert.equal(pickSame(view, 'build ok', 2), 'old: build ok');
});

test('a terminal prints a line more times than the view has it (an agent draws its screen again): the oldest is picked', () => {
  assert.equal(pickSame(['mid: build ok', 'new: build ok'], 'build ok', 2), 'mid: build ok');
});

test('a line that says exactly the same comes before ones that only mention it (a step\'s path in later commands)', () => {
  const view = ['tests/js/x.test.mjs', 'node --test tests/js/x.test.mjs', 'codex exec "review tests/js/x.test.mjs"'];
  assert.equal(pickSame(view, printedText('● Write(tests\\js\\x.test.mjs)'), 0), 'tests/js/x.test.mjs');
});

test('a line the view hasn\'t is not there: nothing is picked rather than one that only shares a word', () => {
  assert.equal(pickSame(['a reply that mentions work-window'], printedText('● Write(work-window\\_make.mjs)'), 0), undefined);
});
