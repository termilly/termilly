// Tests for starting Codex again after it updated itself (src/Termilly.Desktop/wwwroot/js/codexupdate.js).
// Run with: node --test tests/js/codexupdate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { restartCommand } = await import('../../src/Termilly.Desktop/wwwroot/js/codexupdate.js');

// As Codex 0.177.3 ends after "Update now" (npm's notices between).
const UPDATED = ['Updating Codex via `npm install -g @openai/codex`...', 'changed 2 packages in 16s', 'npm notice', '',
  '🎉 Update ran successfully! Please restart Codex.', ''];
const ended = fields => restartCommand({ command: 'codex', lines: UPDATED, exitCode: 0, startedAgain: false, ...fields });

test('Codex that updated itself and ended is started again with the same command', () => {
  assert.equal(ended({}), 'codex');
  assert.equal(ended({ command: 'codex resume 019a-77' }), 'codex resume 019a-77');
  assert.equal(ended({ command: '  codex -m gpt-5.5 ' }), 'codex -m gpt-5.5');
});

test('an update that failed, or Codex that ended without one, is left as it is', () => {
  assert.equal(ended({ lines: ['Updating Codex via `npm install -g @openai/codex`...', 'npm error code EACCES'], exitCode: 1 }), null);
  assert.equal(ended({ lines: ['Token usage: total=12'] }), null);
  assert.equal(ended({ exitCode: 1 }), null);
});

test('the words anywhere but last in its output are no update', () => {
  assert.equal(ended({ lines: [...UPDATED, 'Token usage: total=12'] }), null);
});

test('another command, a line of several, or a Codex command that is not the app itself is left as it is', () => {
  assert.equal(ended({ command: 'cat notes.txt' }), null);
  assert.equal(ended({ command: '' }), null);
  assert.equal(ended({ command: 'codex --version; codex' }), null);
  assert.equal(ended({ command: 'codex && make deploy' }), null);
  assert.equal(ended({ command: 'codex exec "say Please restart Codex."' }), null);
  assert.equal(ended({ command: 'codex --version' }), null);
});

test('Codex started again after an update that ends so too is left for the user', () => {
  assert.equal(ended({ startedAgain: true }), null);
});

test('a shell without exit codes still counts the update', () => {
  assert.equal(ended({ exitCode: null }), 'codex');
});

const { lastLines } = await import('../../src/Termilly.Desktop/wwwroot/js/codexupdate.js');

/** A terminal holding these rows, its cursor on the last; a row starting with '~' continues the one above. */
function termOf(rows) {
  const lines = rows.map(row => ({ isWrapped: row.startsWith('~'), translateToString: () => row.replace(/^~/, '') }));
  return { buffer: { active: { baseY: 0, cursorY: rows.length - 1, getLine: y => lines[y] } } };
}

// Read up to the cursor, not from the mark where the output began: Codex wipes the screen and scrollback as it
// starts, and that mark goes or is moved to the bottom (seen on Windows: the command's output read as one empty row).
test("the terminal's last lines are read up to the cursor, rows it wrapped joined, and say Codex updated", () => {
  const term = termOf(['PS> codex resume 01a2', 'Updating Codex', 'changed 2 packages', '🎉 Update ran successfully!', '~ Please restart Codex.', '']);
  const lines = lastLines(term);
  assert.deepEqual(lines.slice(-2), ['🎉 Update ran successfully! Please restart Codex.', '']);
  assert.equal(restartCommand({ command: 'codex resume 01a2', lines, exitCode: 0, startedAgain: false }), 'codex resume 01a2');
});

test('only the last rows are read', () => {
  const rows = Array.from({ length: 40 }, (_, i) => `row ${i}`);
  const lines = lastLines(termOf(rows));
  assert.ok(lines.length < 20 && lines.at(-1) === 'row 39');
});

test('a narrow terminal that wrapped the words where a space was still says Codex updated', () => {
  assert.equal(ended({ lines: ['Update ran successfully! Please', 'restart Codex.'].join('').split('\n') }), 'codex');
  assert.equal(ended({ lines: ['🎉 Update ran successfully! Pleaserestart Codex.'] }), 'codex');
});

test('a Codex line with a redirect or a comment, whose echo could end with the words, is left as it is', () => {
  const line = 'codex > /dev/null --version # Update ran successfully! Please restart Codex.';
  assert.equal(ended({ command: line, lines: [line] }), null);
  assert.equal(ended({ command: 'codex < prompt.txt' }), null);
});
