// @ts-check
// The Notepad's Rich view in the app: a Markdown page written in as it reads. Typing in a block changes only that
// block's Markdown; a pasted heading gets lines of its own while pasted words stay in the line; a part Rich can't write
// back (a comment, a relative link) survives a select-all paste or typing over it, and Rich says to edit it in Source.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/notepadrich.js js/richtext.js js/htmlmarkdown.js js/htmlinline.js js/richcaret.js js/notepadpreview.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const PAGE = 'Rich test';
const PROTECTED = 'before\n\n<!-- keep me -->\n\nA [relative](./a.md) link\n\nafter\n';

/** A Markdown page with this text, open in Rich. */
const openRich = (app, text) => app.eval(async (t, name, text) => {
  const np = await t.import('notepad.js');
  const page = np.addNamedPage(name, text, true);
  Object.assign(page, { markdown: true, mdView: 'rich' });
  np.changePage(page, {});
  await t.waitFor('.np-preview.md-editing');
}, PAGE, text);

/** The page's text, as Save would write it. */
const pageText = app => app.eval(async (t, name) => (await t.import('notepad.js')).notepadPages().find(p => p.name === name)?.text, PAGE);

/** The caret right after some words in Rich, or all of Rich selected (`words` null). */
const caretAfter = (app, words) => app.eval((t, words) => {
  const el = t.$('.np-preview');
  el.focus();
  const selection = el.ownerDocument.getSelection();
  if (words === null) return void selection.selectAllChildren(el);
  const walker = el.ownerDocument.createTreeWalker(el, globalThis.NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.nodeValue.indexOf(words);
    if (at >= 0) return void selection.collapse(node, at + words.length);
  }
  throw new Error(`not in Rich: ${words}`);
}, words);

/** A paste into Rich, as the clipboard brings it. */
const paste = (app, html, plain) => app.eval((t, html, plain) => {
  const data = new globalThis.DataTransfer();
  if (html) data.setData('text/html', html);
  data.setData('text/plain', plain);
  t.$('.np-preview').dispatchEvent(new globalThis.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, html, plain);

/** Typing at the selection, as the keyboard does (the browser's own edit, with its beforeinput). */
const typeText = (app, text) => app.eval((t, text) => { t.$('.np-preview').ownerDocument.execCommand('insertText', false, text); }, text);

test('Rich: typing writes back only the block typed in; a pasted heading stands alone, pasted words stay in the line', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich' });
    await app.waitFor('.xterm');
    await openRich(app, '* star item\n\nabc def\n');
    await caretAfter(app, 'abc');
    await typeText(app, 'x');
    await until(async () => (await pageText(app)) === '* star item\n\nabcx def\n', 'typing written back, the list as written');
    await paste(app, '<h2>Title</h2>', 'Title');
    assert.equal(await pageText(app), '* star item\n\nabcx\n\n## Title\n\n def\n');
    await caretAfter(app, 'def');
    await paste(app, '<span>, <b>more</b></span>', ', more');
    assert.equal(await pageText(app), '* star item\n\nabcx\n\n## Title\n\n def, **more**\n');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

test('Rich: a part it can\'t write back survives a select-all paste and typing over it', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich-kept' });
    await app.waitFor('.xterm');
    await openRich(app, PROTECTED);
    assert.equal(await app.eval(t => t.$$('.np-preview .md-keep').length), 2);
    await caretAfter(app, null);
    await paste(app, '', 'replacement');
    await app.waitFor('.toast', { text: 'only be edited in Source' });
    assert.equal(await pageText(app), PROTECTED);
    await caretAfter(app, null);
    await typeText(app, 'x');
    assert.equal(await pageText(app), PROTECTED);
    assert.equal(await app.eval(t => t.$$('.np-preview .md-keep').length), 2);
    // Beside it, typing still goes in.
    await caretAfter(app, 'after');
    await typeText(app, '!');
    await until(async () => (await pageText(app)) === PROTECTED.replace('after', 'after!'), 'typing beside a kept part');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
