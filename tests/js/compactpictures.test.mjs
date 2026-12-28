// Tests for pasting a picture into the Chat view's prompt box (js/compactpictures.js).
// Run with: node --test tests/js/compactpictures.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

await import('./domstub.mjs');
const { wirePictures, pictureCopies, showPictures } = await import('../../src/Termilly.Desktop/wwwroot/js/compactpictures.js');

const { PictureCopies } = await import('../../src/Termilly.Desktop/wwwroot/js/picturecopies.js');
const { makeThumbnail } = await import('../../src/Termilly.Desktop/wwwroot/js/thumbnail.js');

/** Pictures that load at a size, and a canvas that draws them. */
function makeImages(naturalWidth, naturalHeight) {
  globalThis.Image = class { naturalWidth = naturalWidth; naturalHeight = naturalHeight; async decode() {} };
  globalThis.document.createElement = () => ({ getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:small' });
}

const listenersOf = () => {
  const on = {};
  return { on, addEventListener: (type, fn) => { on[type] = fn; }, querySelector: () => null };
};

test('Ctrl+V with a picture asks the agent for it as soon as the paste is done with the clipboard, with no wait on top', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const input = listenersOf();
  const el = listenersOf();
  const typed = [];
  wirePictures({ el, input, term: () => null, line: () => '', row: () => '', canSend: () => true,
    type: data => typed.push(data), renumbers: () => false, elsewhere: () => false });
  const clipboardData = { items: [{ kind: 'file', type: 'image/png' }], getData: () => '' };
  input.on.paste({ clipboardData, preventDefault() {} });
  assert.equal(typed.length, 0, 'not while the paste still holds the clipboard');
  t.mock.timers.tick(0); // native Alt+V got it 0.3 s sooner while this waited 250 ms
  assert.equal(typed.length, 1);
});

test('a picture the agent takes a while over (Claude Code on Windows reads the clipboard through PowerShell) is not reported as missing', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const input = listenersOf();
  let noted = false;
  const ownerDocument = { createElement: () => { noted = true; throw new Error('noted'); } };
  const el = { ...listenersOf(), ownerDocument };
  let line = null;
  let wrote = () => {};
  const term = { onWriteParsed: fn => { wrote = fn; return { dispose() {} }; } };
  wirePictures({ el, input, term: () => term, line: () => line, row: () => line, canSend: () => true,
    type: () => {}, renumbers: () => false, elsewhere: () => false });
  input.on.keydown({ key: 'v', code: 'KeyV', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, preventDefault() {} });
  const slowRead = 12000; // measured 4.4-5.8 s for PowerShell's clipboard check alone, before the picture is saved
  t.mock.timers.tick(slowRead);
  line = '[Image #1] ';
  wrote();
  await new Promise(r => setImmediate(r));
  t.mock.timers.tick(60000); // well past any wait: the picture that came ended it
  await new Promise(r => setImmediate(r));
  assert.equal(noted, false);
});

test('removing the only picture leaves the agent\'s line empty: that counts as removed, not as still there', async () => {
  const input = { ...listenersOf(), value: '[Image #1]', focus() {}, dispatchEvent() {} };
  const el = { ...listenersOf(), querySelector: () => null, ownerDocument: { activeElement: null, body: {} } };
  let line = '[Image #1] ';
  let wrote = () => {};
  const term = { onWriteParsed: fn => { wrote = fn; return { dispose() {} }; } };
  wirePictures({ el, input, term: () => term, line: () => line, row: () => line, lineShown: () => true,
    canSend: () => true, type: () => { line = null; }, renumbers: () => true, elsewhere: () => false });
  el.on.click({ target: { closest: part => (part === 'button.cv-pic-open' ? null : { dataset: { n: '1' } }) } });
  await Promise.resolve();
  wrote();
  await new Promise(r => setImmediate(r));
  assert.equal(input.value, '', 'its mark leaves the box, as it does once removed');
});

test('a picture pasted to an agent on a paired computer types nothing: it would read that computer’s clipboard', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const input = listenersOf();
  const el = { ...listenersOf(), ownerDocument: globalThis.document };
  const typed = [];
  wirePictures({ el, input, term: () => null, line: () => '', row: () => '', canSend: () => true,
    type: data => typed.push(data), renumbers: () => false, elsewhere: () => true });
  input.on.keydown({ key: 'v', code: 'KeyV', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, preventDefault() {} });
  assert.deepEqual(typed, []);
});

test('the picture of a paste is kept as a copy, under the number the agent gave it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const input = listenersOf();
  const el = listenersOf();
  let line = '';
  let wrote = () => {};
  const term = { onWriteParsed: fn => { wrote = fn; return { dispose() {} }; } };
  wirePictures({ el, input, term: () => term, line: () => line, row: () => line, canSend: () => true,
    type: () => {}, renumbers: () => false, elsewhere: () => false });
  const file = new Blob(['x'], { type: 'image/png' });
  input.on.paste({ clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }], getData: () => '' }, preventDefault() {} });
  t.mock.timers.tick(0);
  line = '[Image #3]';
  wrote();
  await new Promise(r => setImmediate(r));
  assert.equal((await pictureCopies(el).of([3], 0)).pictures.get(3), file);
});

test('a picture with a copy can be opened, one pasted in the terminal shows as a glyph, and both can be removed', async () => {
  const row = { innerHTML: '', hidden: true, classList: { toggle() {} } };
  const el = { querySelector: () => row };
  const copy = new Blob(['x'], { type: 'image/png' });
  pictureCopies(el).keep(2, copy);
  makeImages(256, 192);
  showPictures(el, [1, 2], 0);
  assert.equal(row.hidden, false);
  await makeThumbnail(copy);
  await new Promise(r => setImmediate(r));
  const [first, second] = row.innerHTML.split('data-n="2"');
  assert.doesNotMatch(first, /<img/);
  assert.match(second, /<button class="cv-pic-open" title="Image #2"><img src="data:small"/);
  assert.match(first, /title="Remove Image #1"/);
  assert.match(second, /title="Remove Image #2"/);
  // Its number may be another picture's by now: no preview of the wrong one.
  showPictures(el, [2], Date.now() + 1000);
  assert.doesNotMatch(row.innerHTML, /<img/);
});

test('of two pictures pasted together none is shown until both came: the first to come may be either', () => {
  const copies = new PictureCopies(() => 5);
  const [a, b] = [new Blob(['a']), new Blob(['b'])];
  copies.expect(a, []);
  const second = copies.expect(b, []);
  copies.settle([1]);
  assert.equal(copies.copyOf(1, 0), null);
  copies.settle([1, 2]);
  assert.equal(copies.came(second), true);
  assert.equal(copies.copyOf(1, 0), a);
  assert.equal(copies.copyOf(2, 0), b);
});

test('once a picture is removed, the one left shows its own picture under its new number', async () => {
  const row = { innerHTML: '', hidden: true, classList: { toggle() {} } };
  const input = { ...listenersOf(), value: '', focus() {}, dispatchEvent() {} };
  const el = { ...listenersOf(), querySelector: () => row, ownerDocument: { activeElement: null, body: {} } };
  const [a, b] = [new Blob(['a']), new Blob(['b'])];
  pictureCopies(el).keep(1, a);
  pictureCopies(el).keep(2, b);
  makeImages(256, 192);
  let n = 0;
  globalThis.document.createElement = () => { const name = `data:${++n}`; return { getContext: () => ({ drawImage() {} }), toDataURL: () => name }; };
  await makeThumbnail(a);
  await makeThumbnail(b);
  let line = '[Image #1][Image #2]';
  let wrote = () => {};
  const term = { onWriteParsed: fn => { wrote = fn; return { dispose() {} }; } };
  wirePictures({ el, input, term: () => term, line: () => line, row: () => line, lineShown: () => true,
    canSend: () => true, type: () => { line = '[Image #1]'; }, renumbers: () => true, elsewhere: () => false });
  el.on.click({ target: { closest: () => ({ dataset: { n: '1' } }) } });
  await Promise.resolve();
  wrote();
  await new Promise(r => setImmediate(r));
  assert.match(row.innerHTML, /src="data:2"/);
  assert.doesNotMatch(row.innerHTML, /src="data:1"/);
});
