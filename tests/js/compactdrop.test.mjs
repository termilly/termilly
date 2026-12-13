// Tests for files and folders dropped on the Chat view (js/compactdrop.js): their names go into the prompt box at the
// caret, inside the agent's folder as paths from it, and a terminal's own drop is left to the Chat view while it shows
// (js/terminals.js). Run with: node --test tests/js/compactdrop.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { droppedText, spacedNames, dropInChat } = await import(`${js}/compactdrop.js`);
const { typePaths } = await import(`${js}/terminals.js`);
const { setPromptBox } = await import(`${js}/agentbox.js`);
const { PAGE } = await import(`${js}/protocol.js`);

test('a file in the agent\'s folder goes in as its path from there', () => {
  assert.equal(droppedText(['D:\\repo\\src\\app.js'], 'D:\\repo'), 'src\\app.js');
  assert.equal(droppedText(['/home/me/repo/docs'], '/home/me/repo/'), 'docs');
});

test('a file elsewhere, or the folder itself, goes in whole', () => {
  assert.equal(droppedText(['C:\\other\\notes.txt'], 'D:\\repo'), 'C:\\other\\notes.txt');
  assert.equal(droppedText(['D:\\repo'], 'D:\\repo'), 'D:\\repo');
  assert.equal(droppedText(['D:\\repo2\\a.txt'], 'D:\\repo'), 'D:\\repo2\\a.txt');
  assert.equal(droppedText(['/tmp/a'], null), '/tmp/a');
});

test('several go in one after another, a name with spaces in quotes', () => {
  assert.equal(droppedText(['D:\\repo\\My notes.md', 'D:\\repo\\b.js'], 'D:\\repo'), '"My notes.md" b.js');
});

test('names go in at the caret apart from the words around, a space after them', () => {
  assert.equal(spacedNames('look at please', 8, 8, 'a.js'), 'a.js ');
  assert.equal(spacedNames('look at', 7, 7, 'a.js'), ' a.js ');
  assert.equal(spacedNames('', 0, 0, 'a.js'), 'a.js ');
  assert.equal(spacedNames('see THIS now', 4, 8, 'a.js'), 'a.js');
  assert.equal(spacedNames('seeTHIS', 3, 7, 'a.js'), ' a.js ');
});

const typed = () => sentToHost.filter(m => m.type === PAGE.input).map(m => m.data);
/** A terminal with an agent in a folder. @param {string} id */
const terminal = id => /** @type {any} */ ({ id, profile: 'none', tags: [], agent: { folder: 'D:\\repo' }, view: { term: { focus() {} } } });

test('with the Chat view showing, dropped files go in its box as names apart from the words, nothing typed', async () => {
  const put = [];
  setPromptBox({ shows: () => true, put: (tab, text, sendNow, apart) => { put.push({ id: tab.id, text, sendNow, apart }); return true; } });
  const before = typed().length;
  await typePaths(terminal('chat'), ['D:\\repo\\src\\a.js', 'D:\\repo\\My notes.md']);
  assert.deepEqual(put, [{ id: 'chat', text: 'src\\a.js "My notes.md"', sendNow: false, apart: true }]);
  assert.equal(typed().length, before);
});

test('with no Chat view, the terminal types them as before', async () => {
  setPromptBox({ shows: () => false, put: () => false });
  assert.equal(dropInChat(terminal('full'), ['D:\\repo\\a.js']), false);
  await typePaths(terminal('full'), ['D:\\repo\\a.js']);
  assert.equal(typed().at(-1), '"D:\\repo\\a.js" ');
});

test('an agent at a drive\'s or the disk\'s root still gets paths from there', () => {
  assert.equal(droppedText(['C:\\src\\a.js'], 'C:\\'), 'src\\a.js');
  assert.equal(droppedText(['/etc/hosts'], '/'), 'etc/hosts');
});

test('case counts in Linux and macOS paths, not in Windows ones', () => {
  assert.equal(droppedText(['/repo/a.js'], '/Repo'), '/repo/a.js');
  assert.equal(droppedText(['d:\\REPO\\a.js'], 'D:\\repo'), 'a.js');
});
