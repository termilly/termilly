// @ts-check
// A Markdown file in the Notepad, as a user edits it: opened from disk, formatted with the row's buttons (H1 to H4 among
// them) and its keys (Ctrl+B, Ctrl+I, Ctrl+K, Enter in a list), seen in Source, Split and Preview (Rich) and written in
// there, then saved and read back from disk. The same in the Notepad's window of its own. A plain text file stays
// plain: no Markdown toolbar, its keys left to the text box, saved as it was with its own line ends.
// The system's Open dialog can't be driven, so the test reads the file and hands the page what that dialog leads to
// (t.fromHost); Save writes it through the app (Features/Notepad.cs), as a page with a file needs no dialog.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/notepad.js js/notepadformat.js js/notepadpreview.js js/notepadrich.js js/notepadviews.js js/markdownedit.js src/Termilly.App/Features/Notepad*.cs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const MARKDOWN = '# Notes\n\nhello world\n\nplain line\n';
/** What the Source steps make of it (bold, italic, a bulleted list carried on with Enter, Heading 2). */
const AFTER_SOURCE = '## Notes\n\n**hello** *world*\n\n- plain line\n- next\n';
/** And then Preview's (Ctrl+B, Strikethrough, a link with Ctrl+K). */
const AFTER_RICH = '## Notes\n\n**hello** *world*\n\n- ~~plain~~ [line](https://example.com)\n- **next**\n';
const LINK = 'https://example.com';

/** A folder of its own for the test's files. */
const filesFolder = () => mkdtemp(path.join(tmpdir(), 'termilly-e2e-notepad-'));

/** The Notepad shown, with this file open in a new page: as the Open dialog does once the file is picked. */
async function openFile(app, file) {
  const text = await readFile(file, 'utf8');
  await app.eval(async (t, file, text) => {
    if (t.$('.notepad-panel')?.hidden) t.click('#notepad-button');
    t.fromHost('notepad:opened', { requestId: null, path: file, text });
    await t.waitFor('.np-tabs .pv-tab.on', { text: file.split(/[\\/]/).pop() });
  }, file, text);
}

/** The page shown: its text, and whether it's a Markdown page. */
const shownPage = app => app.eval(async t => {
  const { notepadPages } = await t.import('notepad.js');
  const { state } = await t.import('store.js');
  const page = notepadPages().find(p => p.id === state.notepad.activeId);
  return { text: page?.text, markdown: !!page?.markdown, unsaved: !!page && page.text !== page.saved };
});

/** The text box's selection on some words (the first time they're there), or the caret after them (`caret`). */
const selectInSource = (app, words, caret = false) => app.eval((t, words, caret) => {
  const area = t.$('.np-text');
  const at = area.value.indexOf(words);
  if (at < 0) throw new Error(`not in Source: ${words}`);
  area.focus();
  area.setSelectionRange(caret ? at + words.length : at, at + words.length);
}, words, caret);

/** Preview's selection on some words (in one piece of text). */
const selectInRich = (app, words) => app.eval((t, words) => {
  const el = t.$('.np-preview');
  const doc = el.ownerDocument;
  el.focus();
  const walker = doc.createTreeWalker(el, doc.defaultView.NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.nodeValue.indexOf(words);
    if (at < 0) continue;
    const range = doc.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + words.length);
    doc.getSelection().removeAllRanges();
    doc.getSelection().addRange(range);
    return;
  }
  throw new Error(`not in Preview: ${words}`);
}, words);

/**
 * A key pressed with Ctrl (or none, `ctrl` false) where the focus is: whether the page took it (prevented the default).
 * @returns {Promise<boolean>}
 */
const press = (app, selector, key, ctrl = true) => app.eval((t, selector, key, ctrl) => {
  const el = t.$(selector);
  const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
  const event = new el.ownerDocument.defaultView.KeyboardEvent('keydown', { key, code, ctrlKey: ctrl, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
  return event.defaultPrevented;
}, selector, key, ctrl);

/** Typed at the caret, as the keyboard does. */
const typeAtCaret = (app, selector, text) => app.eval((t, selector, text) => {
  const el = t.$(selector);
  el.focus();
  el.ownerDocument.execCommand('insertText', false, text);
}, selector, text);

/** A heading button clicked, and it showing pressed. */
async function pickHeading(app, level) {
  await app.click(`[data-heading="${level}"]`);
  await app.waitFor(`[data-heading="${level}"][aria-pressed="true"]`);
}

/** A view picked in the view switch, and the switch showing it. */
async function pickView(app, view) {
  await app.click(`[data-md-view="${view}"]`);
  await app.waitFor(`[data-md-view="${view}"][aria-pressed="true"]`);
}

/** What shows: the text box, the page as it reads, and whether that can be written in. */
const shownViews = app => app.eval(t => ({
  source: t.visible('.np-text'), preview: t.visible('.np-preview'), editable: !!t.$('.np-preview')?.isContentEditable,
  row: t.visible('.np-mdbar'), formatRow: t.visible('.np-format'),
}));

/** Saved with Ctrl+S, the toast said so, and the file's text on disk. */
async function saveWithKeys(app, file, focus) {
  const name = path.basename(file);
  await app.eval(t => { for (const toast of t.$$('.toast')) toast.remove(); });
  assert.equal(await press(app, focus, 's'), true, 'Ctrl+S is the Notepad\'s');
  await app.waitFor('.toast', { text: `Saved ${name}` });
  return readFile(file, 'utf8');
}

/** Source: bold from the row, italic with Ctrl+I, a bulleted list carried on with Enter, Heading 2 from its button. */
async function formatInSource(app) {
  await selectInSource(app, 'hello');
  await app.click('[data-md="bold"]');
  await selectInSource(app, 'world');
  assert.equal(await press(app, '.np-text', 'i'), true, 'Ctrl+I is the format row\'s');
  await selectInSource(app, 'plain line', true);
  await app.click('[data-md="bullets"]');
  assert.equal(await press(app, '.np-text', 'Enter', false), true, 'Enter in a list starts the next item');
  await typeAtCaret(app, '.np-text', 'next');
  await selectInSource(app, 'Notes', true);
  await pickHeading(app, 2);
  assert.equal((await shownPage(app)).text, AFTER_SOURCE);
}

/** Preview (Rich): Ctrl+B on a word, Strikethrough from the row, a link with Ctrl+K and its dialog. */
async function formatInRich(app) {
  await selectInRich(app, 'next');
  assert.equal(await press(app, '.np-preview', 'b'), true, 'Ctrl+B in Preview is the format row\'s');
  await until(async () => (await shownPage(app)).text.includes('- **next**'), 'bold in Preview written back');
  await selectInRich(app, 'plain');
  await app.click('[data-md="strike"]');
  await until(async () => (await shownPage(app)).text.includes('~~plain~~'), 'strikethrough in Preview written back');
  await selectInRich(app, 'line');
  assert.equal(await press(app, '.np-preview', 'k'), true, 'Ctrl+K in Preview asks for the address');
  await app.waitFor('[data-address]');
  await app.type('[data-address]', LINK);
  await app.click('.dialog-actions [data-ok]');
  await until(async () => (await shownPage(app)).text === AFTER_RICH, 'the link written back');
}

test('a Markdown file: formatted in Source, seen in Split, written in Preview, saved to disk as Markdown', async () => {
  const folder = await filesFolder();
  const file = path.join(folder, 'notes.md');
  let app, failed = true;
  try {
    await writeFile(file, MARKDOWN);
    app = await startApp({ name: 'notepad-markdown' });
    await app.waitFor('.xterm');
    await openFile(app, file);
    assert.equal((await shownPage(app)).markdown, true, 'a .md file opens as a Markdown page');
    assert.deepEqual(await shownViews(app), { source: true, preview: false, editable: false, row: true, formatRow: true }, 'Source first');

    await formatInSource(app);

    await pickView(app, 'split');
    assert.deepEqual(await shownViews(app), { source: true, preview: true, editable: false, row: true, formatRow: true }, 'Split shows both');
    await until(() => app.eval(t => t.$$('.np-preview li').length === 2 && t.text('.np-preview h2') === 'Notes'
      && t.text('.np-preview strong') === 'hello' && t.text('.np-preview em') === 'world'), 'Split draws the Markdown');

    await pickView(app, 'rich');
    await app.waitFor('.np-preview.md-editing');
    assert.deepEqual(await shownViews(app), { source: false, preview: true, editable: true, row: true, formatRow: true }, 'Preview alone, written in');
    await app.click('[data-np="markdown"]');
    assert.deepEqual(await shownViews(app), { source: false, preview: true, editable: true, row: false, formatRow: false }, 'the Markdown button only hides the toolbar');
    await app.click('[data-np="markdown"]');
    await formatInRich(app);
    assert.equal(await app.eval(t => t.$('.np-preview a.md-link')?.dataset.href), LINK);

    await pickView(app, 'source');
    assert.equal(await app.eval(t => t.$('.np-text').value), AFTER_RICH, 'Source shows what Preview wrote');
    assert.equal((await shownPage(app)).unsaved, true, 'not saved yet');
    assert.equal(await saveWithKeys(app, file, '.np-text'), AFTER_RICH);
    assert.equal((await shownPage(app)).unsaved, false, 'saved');
    failed = false;
  } finally {
    await app?.stop({ failed });
    await rm(folder, { recursive: true, force: true });
  }
});

test('a Markdown file in the Notepad\'s own window: formatted, written in Preview, saved to disk', async () => {
  const folder = await filesFolder();
  const file = path.join(folder, 'window.md');
  let app, failed = true;
  try {
    await writeFile(file, MARKDOWN);
    app = await startApp({ name: 'notepad-markdown-window' });
    await app.waitFor('.xterm');
    await openFile(app, file);
    await app.click('[data-np="detach"]');
    await until(() => app.eval(async t => (await t.import('windows.js')).isDetached('notepad')), 'the Notepad in a window of its own');
    await app.waitFor('.detached-window .np-text');

    await formatInSource(app);
    await pickView(app, 'split');
    await until(() => app.eval(t => t.text('.detached-window .np-preview strong') === 'hello'), 'Split draws in the window');
    await pickView(app, 'rich');
    await app.waitFor('.detached-window .np-preview.md-editing');
    await formatInRich(app);
    assert.equal(await saveWithKeys(app, file, '.np-preview'), AFTER_RICH);
    failed = false;
  } finally {
    await app?.stop({ failed });
    await rm(folder, { recursive: true, force: true });
  }
});

test('a plain text file stays plain: no Markdown toolbar, its keys left to the text box, saved with its own line ends', async () => {
  const folder = await filesFolder();
  const file = path.join(folder, 'plain.txt');
  const text = 'one **two**\r\n- item\r\n';
  let app, failed = true;
  try {
    await writeFile(file, text);
    app = await startApp({ name: 'notepad-plain' });
    await app.waitFor('.xterm');
    await openFile(app, file);
    assert.equal((await shownPage(app)).markdown, false, 'a .txt file opens as plain text');
    assert.deepEqual(await shownViews(app), { source: true, preview: false, editable: false, row: false, formatRow: false });
    assert.equal(await app.eval(t => t.visible('[data-md-view]')), true, 'the view switch always shows');

    await selectInSource(app, 'one');
    assert.equal(await press(app, '.np-text', 'b'), false, 'Ctrl+B is left to the text box');
    assert.equal(await press(app, '.np-text', 'i'), false, 'Ctrl+I is left to the text box');
    await selectInSource(app, '- item', true);
    assert.equal(await press(app, '.np-text', 'Enter', false), false, 'Enter makes no list item');
    await typeAtCaret(app, '.np-text', '!');
    assert.equal((await shownPage(app)).text, 'one **two**\n- item!\n');

    assert.equal(await saveWithKeys(app, file, '.np-text'), 'one **two**\r\n- item!\r\n', 'its own line ends, nothing else changed');
    assert.equal((await shownPage(app)).markdown, false, 'still plain once saved');
    failed = false;
  } finally {
    await app?.stop({ failed });
    await rm(folder, { recursive: true, force: true });
  }
});
