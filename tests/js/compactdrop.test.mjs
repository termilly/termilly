// Tests for files and folders dropped on the Chat view (js/compactdrop.js): they go into the prompt box whole, their
// names (js/boxfiles.js) at the caret apart from the words, and a terminal's own drop is left to the Chat view while it
// shows (js/terminals.js). Run with: node --test tests/js/compactdrop.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { spacedNames, dropInChat } = await import(`${js}/compactdrop.js`);
const { typePaths } = await import(`${js}/terminals.js`);
const { setPromptBox } = await import(`${js}/agentbox.js`);
const { PAGE } = await import(`${js}/protocol.js`);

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

test('with the Chat view showing, dropped files go to its box by their whole paths, nothing typed', async () => {
  const put = [];
  setPromptBox({ shows: () => true, put: () => false, putFiles: (tab, paths) => { put.push({ id: tab.id, paths }); return true; } });
  const before = typed().length;
  await typePaths(terminal('chat'), ['D:\\repo\\src\\a.js', 'D:\\repo\\My notes.md']);
  assert.deepEqual(put, [{ id: 'chat', paths: ['D:\\repo\\src\\a.js', 'D:\\repo\\My notes.md'] }]);
  assert.equal(typed().length, before);
});

test('with no Chat view, the terminal types them as before', async () => {
  setPromptBox({ shows: () => false, put: () => false, putFiles: () => false });
  assert.equal(dropInChat(terminal('full'), ['D:\\repo\\a.js']), false);
  await typePaths(terminal('full'), ['D:\\repo\\a.js']);
  assert.equal(typed().at(-1), '"D:\\repo\\a.js" ');
});
