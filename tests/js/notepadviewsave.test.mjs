// Tests that a Notepad page's Markdown view (js/notepadviews.js setMdView, as the view switch sets it) is saved with
// the workspaces and comes back after a restart, through the store's own save and restore (js/store.js).
// Run with: node --test tests/js/notepadviewsave.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load; what the page sends the host is kept, to read the save back.
/** @type {any[]} */
const sent = [];
globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage: (/** @type {string} */ text) => sent.push(JSON.parse(text)) } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
// The modules' own timers don't keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, saveNow, restore } = await import(`${js}store.js`);
const { PAGE } = await import(`${js}protocol.js`);
const { MD_VIEW, mdViewOf, setMdView } = await import(`${js}notepadviews.js`);

/** What the last save sent the host, as the host keeps it and gives it back at the next start. */
function lastSaved() {
  saveNow();
  const message = sent.findLast(m => m.type === PAGE.stateSave);
  assert.ok(message, 'nothing was saved');
  return JSON.parse(JSON.stringify(message.state));
}

test('each page\'s view, set on the switch, comes back after a restart', () => {
  const md = { id: 'n1', name: 'notes.md', text: '# Notes', markdown: true };
  const other = { id: 'n2', name: 'readme.md', text: '- [ ] a', markdown: true };
  const plain = { id: 'n3', name: 'Note 1', text: 'plain' };
  state.notepad = { open: true, pages: [md, other, plain], activeId: 'n1' };
  setMdView(md, MD_VIEW.split);
  setMdView(other, MD_VIEW.rich);
  const saved = lastSaved();

  state.notepad = { open: false, pages: [], activeId: null };
  restore(saved);
  const views = state.notepad.pages.map(p => mdViewOf(p));
  assert.deepEqual(views, [MD_VIEW.split, MD_VIEW.rich, MD_VIEW.source]);
});

test('a view the switch doesn\'t have isn\'t kept', () => {
  const md = { id: 'n1', name: 'notes.md', text: '', markdown: true, mdView: MD_VIEW.split };
  setMdView(md, 'wysiwyg');
  assert.equal(md.mdView, MD_VIEW.split);
});

test('a view saved by something else (an older or newer build) shows the Markdown', () => {
  state.notepad = { open: true, pages: [{ id: 'n1', name: 'a.md', text: '', markdown: true, mdView: 'columns' }], activeId: 'n1' };
  const saved = lastSaved();
  restore(saved);
  assert.equal(mdViewOf(state.notepad.pages[0]), MD_VIEW.source);
});
