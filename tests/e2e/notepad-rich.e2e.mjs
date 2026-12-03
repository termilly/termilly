// @ts-check
// The Notepad's Rich view in the app: a Markdown page written in as it reads. Typing in a block changes only that
// block's Markdown; a pasted heading gets lines of its own, splitting a bold or a link it lands in into two that still
// read so, while pasted words stay in the line; a part Rich can't write back (a comment, a relative link) survives a
// select-all paste, the format row, a drop and the browser's own typing or deleting over it, and Rich says to edit it
// in Source.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/notepadrich.js js/richtext.js js/htmlmarkdown.js js/htmlinline.js js/richcaret.js js/notepadpreview.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

const PAGE = 'Rich test';
const PROTECTED = 'before\n\n<!-- keep me -->\n\nA [relative](./a.md) link\n\nafter\n';
const REFUSED = 'only be edited in Source';

/** A Markdown page with this text, open in Rich. */
const openRich = (app, text) => app.eval(async (t, name, text) => {
  const np = await t.import('notepad.js');
  const page = np.addNamedPage(name, text, true);
  Object.assign(page, { markdown: true, mdView: 'rich' });
  np.changePage(page, {});
  await t.waitFor('.np-preview.md-editing');
}, PAGE, text);

/** The page's text, as Save would write it (the newest page of that name). */
const pageText = app => app.eval(async (t, name) => (await t.import('notepad.js')).notepadPages().findLast(p => p.name === name)?.text, PAGE);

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

/** The selection on Rich's second kept part (the relative link's paragraph), or from the first block into the last. */
const selectKept = app => app.eval(t => {
  const el = t.$('.np-preview');
  const range = el.ownerDocument.createRange();
  range.selectNode(el.querySelectorAll('.md-keep')[1]);
  el.focus();
  el.ownerDocument.getSelection().removeAllRanges();
  el.ownerDocument.getSelection().addRange(range);
});
const selectAcross = app => app.eval(t => {
  const el = t.$('.np-preview');
  const range = el.ownerDocument.createRange();
  range.setStart(el.firstElementChild.querySelector('p').firstChild, 2);
  range.setEnd(el.lastElementChild.querySelector('p').firstChild, 2);
  el.focus();
  el.ownerDocument.getSelection().removeAllRanges();
  el.ownerDocument.getSelection().addRange(range);
});

/** A paste into Rich, as the clipboard brings it. */
const paste = (app, html, plain) => app.eval((t, html, plain) => {
  const data = new globalThis.DataTransfer();
  if (html) data.setData('text/html', html);
  data.setData('text/plain', plain);
  t.$('.np-preview').dispatchEvent(new globalThis.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, html, plain);

/** Text dropped onto Rich's second kept part. */
const dropOnKept = app => app.eval(t => {
  const box = t.$$('.np-preview .md-keep')[1].getBoundingClientRect();
  const data = new globalThis.DataTransfer();
  data.setData('text/plain', 'Z');
  t.$('.np-preview').dispatchEvent(new globalThis.DragEvent('drop', {
    dataTransfer: data, clientX: box.left + 5, clientY: box.top + box.height / 2, bubbles: true, cancelable: true,
  }));
});

/** The browser's own edit at the selection: typing, or deleting it (with their beforeinput). */
const typeText = (app, text) => app.eval((t, text) => { t.$('.np-preview').ownerDocument.execCommand('insertText', false, text); }, text);
const deleteSelection = app => app.eval(t => { t.$('.np-preview').ownerDocument.execCommand('delete'); });

/** The caret between Rich's blocks, right before its second kept part (or after it, `after`). */
const caretBesideKept = (app, after) => app.eval((t, after) => {
  const el = t.$('.np-preview');
  const kept = el.querySelectorAll('.md-keep')[1];
  el.focus();
  el.ownerDocument.getSelection().collapse(el, [...el.children].indexOf(kept) + (after ? 1 : 0));
}, after);

/** A heading button clicked, as the row does. */
const pickHeading = (app, level) => app.click(`[data-heading="${level}"]`);

/** Every block in Rich selected, from the first word's start to the last word's end, as dragging over them does. */
const selectAllBlocks = app => app.eval(t => {
  const el = t.$('.np-preview');
  const walker = el.ownerDocument.createTreeWalker(el, globalThis.NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.nodeValue.trim() ? globalThis.NodeFilter.FILTER_ACCEPT : globalThis.NodeFilter.FILTER_SKIP),
  });
  const first = walker.nextNode();
  let last = first;
  for (let node = first; node; node = walker.nextNode()) last = node;
  const range = el.ownerDocument.createRange();
  range.setStart(first, 0);
  range.setEnd(last, last.nodeValue.length);
  el.focus();
  el.ownerDocument.getSelection().removeAllRanges();
  el.ownerDocument.getSelection().addRange(range);
  el.dispatchEvent(new globalThis.MouseEvent('mouseup', { bubbles: true }));
});

/** The heading buttons showing pressed, by level. */
const pressedHeadings = app => app.eval(t => t.$$('[data-heading][aria-pressed="true"]').map(b => Number(b.dataset.heading)));

/** The toasts gone, so the next refusal shows a toast of its own. */
const clearToasts = app => app.eval(t => { for (const toast of t.$$('.toast')) toast.remove(); });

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
    assert.equal(await pageText(app), '* star item\n\nabcx\n\n## Title\n\ndef\n');
    await caretAfter(app, 'def');
    await paste(app, '<span>, <b>more</b></span>', ', more');
    assert.equal(await pageText(app), '* star item\n\nabcx\n\n## Title\n\ndef, **more**\n');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

test('Rich: a heading button reads the whole selection: H2, a paragraph, H2 shows none pressed, H2 sets all, again takes all off', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich-headings' });
    await app.waitFor('.xterm');
    await openRich(app, '## one\n\ntwo\n\n## three\n');
    await selectAllBlocks(app);
    await until(async () => (await pressedHeadings(app)).length === 0, 'no heading pressed over mixed lines');
    await pickHeading(app, 2);
    await until(async () => (await pageText(app)) === '## one\n\n## two\n\n## three\n', 'Heading 2 set on every line');
    await selectAllBlocks(app);
    await until(async () => (await pressedHeadings(app)).join() === '2', 'H2 pressed once every line is Heading 2');
    await pickHeading(app, 2);
    await until(async () => (await pageText(app)) === 'one\n\ntwo\n\nthree\n', 'H2 again turns every line back to a paragraph');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

test('Rich: a heading pasted into bold words or a link splits them into two that still read so', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich-split' });
    await app.waitFor('.xterm');
    await openRich(app, '**abc def**\n');
    await caretAfter(app, 'abc');
    await paste(app, '<h2>Title</h2>', 'Title');
    assert.equal(await pageText(app), '**abc**\n\n## Title\n\n**def**\n');
    assert.equal(await app.eval(t => t.$('.np-preview').textContent.includes('**')), false);
    await openRich(app, '[my link](https://a.b) end\n');
    await caretAfter(app, 'my');
    await paste(app, '<h2>Title</h2>', 'Title');
    assert.equal(await pageText(app), '[my](https://a.b)\n\n## Title\n\n[link](https://a.b) end\n');
    assert.equal(await app.eval(t => t.$$('.np-preview a.md-link').length), 2);
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

/**
 * The edits that would take in or change a part Rich can't write back: each on a fresh page, each refused on its own
 * (its own toast), the page left exactly as it was.
 * @type {[string, (app: any) => Promise<unknown>][]}
 */
const REFUSED_EDITS = [
  ['a select-all paste', async app => { await caretAfter(app, null); await paste(app, '', 'replacement'); }],
  ['Heading 2 on the kept paragraph', async app => { await selectKept(app); await pickHeading(app, 2); }],
  ['Quote on the kept paragraph', async app => { await selectKept(app); await app.click('[data-md="quote"]'); }],
  ['a plain paste right before it', async app => { await caretBesideKept(app, false); await paste(app, '', 'X'); }],
  ['a pasted fence opened above it', async app => { await caretAfter(app, 'before'); await paste(app, '', '~~~\n\n'); }],
  ['a pasted comment opened above it', async app => { await caretAfter(app, 'before'); await paste(app, '', '<!--\n\n'); }],
  ['a drop onto it', dropOnKept],
  ['typing over a selection across it', async app => { await selectAcross(app); await typeText(app, 'x'); }],
  ['deleting a selection across it', async app => { await selectAcross(app); await deleteSelection(app); }],
];

test('Rich: a part it can\'t write back survives every edit that would take it in, each refused on its own', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich-kept' });
    await app.waitFor('.xterm');
    for (const [name, edit] of REFUSED_EDITS) {
      await openRich(app, PROTECTED);
      assert.equal(await app.eval(t => t.$$('.np-preview .md-keep').length), 2, name);
      await clearToasts(app);
      await edit(app);
      await app.waitFor('.toast', { text: REFUSED });
      assert.equal(await pageText(app), PROTECTED, name);
      assert.equal(await app.eval(t => t.$$('.np-preview .md-keep').length), 2, name);
    }
    // Beside it, typing still goes in.
    await caretAfter(app, 'after');
    await typeText(app, '!');
    await until(async () => (await pageText(app)) === PROTECTED.replace('after', 'after!'), 'typing beside a kept part');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

test('Rich: typing <!-- above a part it can\'t write back is taken back; reopened, that part still shows on its own', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich-typed-comment' });
    await app.waitFor('.xterm');
    await openRich(app, PROTECTED);
    await clearToasts(app);
    await caretAfter(app, 'before');
    for (const c of '<!--') await typeText(app, c);
    await app.waitFor('.toast', { text: REFUSED });
    const text = await pageText(app);
    assert.doesNotMatch(text, /<!--\n/);
    assert.equal(text, PROTECTED.replace('before', 'before<!-'));
    // Reopened through the view switch: Source, then Rich again, drawn from the page's text.
    await app.click('[data-md-view="source"]');
    await app.click('[data-md-view="rich"]');
    await app.waitFor('.np-preview.md-editing');
    const kept = await app.eval(t => t.$$('.np-preview .md-keep').map(k => k.textContent));
    assert.ok(kept.some(words => words.includes('relative')), 'the relative link\'s paragraph is still a block of its own');
    assert.match(await app.eval(t => t.$('.np-preview').textContent), /after/);
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

test('Rich: on an ordinary page, typing <!-- is taken back; reopened, the next paragraph still shows on its own', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich-ordinary-comment' });
    await app.waitFor('.xterm');
    await openRich(app, 'before\n\nafter\n');
    await clearToasts(app);
    await caretAfter(app, 'before');
    for (const c of '<!--') await typeText(app, c);
    await app.waitFor('.toast', { text: REFUSED });
    assert.equal(await pageText(app), 'before<!-\n\nafter\n');
    await app.click('[data-md-view="source"]');
    await app.click('[data-md-view="rich"]');
    await app.waitFor('.np-preview.md-editing');
    assert.deepEqual(await app.eval(t => t.$$('.np-preview p').map(p => p.textContent)), ['before<!-', 'after']);
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});

test('Rich: on an ordinary page, pasting an opened comment or fence after a paragraph is refused; reopened, the next paragraph is its own', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'notepad-rich-ordinary-paste' });
    await app.waitFor('.xterm');
    for (const opened of ['<!--\n\n', '~~~\n\n']) {
      await openRich(app, 'before\n\nafter\n');
      await clearToasts(app);
      await caretAfter(app, 'before');
      await paste(app, '', opened);
      await app.waitFor('.toast', { text: REFUSED });
      assert.equal(await pageText(app), 'before\n\nafter\n', opened);
      await app.click('[data-md-view="source"]');
      await app.click('[data-md-view="rich"]');
      await app.waitFor('.np-preview.md-editing');
      assert.deepEqual(await app.eval(t => t.$$('.np-preview p').map(p => p.textContent)), ['before', 'after'], opened);
      assert.equal(await app.eval(t => t.$$('.np-preview pre').length), 0, opened);
    }
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
