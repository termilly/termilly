// Tests for a Markdown page's views in the Notepad (src/Termilly.Desktop/wwwroot/js/notepadpreview.js and the view kept
// with the page, js/notepadviews.js): the view a page keeps, the page drawn as it reads in Split and Preview (once, a
// moment after typing stops), the two sides scrolling together, and links opened in the browser.
// Run with: node --test tests/js/notepadpreview.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the modules to load (ui.js loads host.js), with a clock the tests move by hand.
/** @type {Map<number, () => void>} */
const timers = new Map();
let nextTimer = 1;
globalThis.window = /** @type {any} */ ({
  addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} },
  setTimeout: (/** @type {() => void} */ run) => { timers.set(nextTimer, run); return nextTimer++; },
  clearTimeout: (/** @type {number} */ id) => timers.delete(id),
});
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = /** @type {any} */ ({ getItem: () => null, setItem() {} });
globalThis.addEventListener = () => {};
globalThis.ResizeObserver = /** @type {any} */ (class { observe() {} });
/** The same clock, for previewDrawer. */
const clock = {
  set: (/** @type {() => void} */ run, /** @type {number} */ ms) => globalThis.window.setTimeout(run, ms),
  clear: (/** @type {unknown} */ id) => globalThis.window.clearTimeout(/** @type {number} */ (id)),
};
const runTimers = () => {
  const due = [...timers.values()];
  timers.clear();
  for (const run of due) run();
};

const { MD_VIEW, mdViewOf, setMdView } = await import('../../src/Termilly.Desktop/wwwroot/js/notepadviews.js');
const { padPreview, previewDrawer, scrollInStep, viewSwitchHtml, PREVIEW_DELAY_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/notepadpreview.js');
const { markdownHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/markdown.js');

/** Boxes scrolled since the browser last told: it tells them with a scroll event later, as a browser does (settle). */
/** @type {Set<ReturnType<typeof fakeEl>>} */
const scrolled = new Set();
/** The scroll events a browser sends after the code that scrolled is done. */
const settle = () => {
  const due = [...scrolled];
  scrolled.clear();
  for (const el of due) el.fire('scroll');
};

/** What took the focus, in turn. @type {unknown[]} */
const focused = [];

/**
 * An element with just what padPreview uses: its events can be fired, and its scrollTop stays within what it can
 * scroll, as a browser keeps it.
 */
function fakeEl(extra = {}) {
  /** @type {Record<string, ((e: any) => void)[]>} */
  const listeners = {};
  const classes = new Set();
  let top = 0;
  const el = {
    get scrollTop() { return top; },
    set scrollTop(v) {
      const kept = Math.max(0, Math.min(v, this.scrollHeight - this.clientHeight));
      if (kept !== top) scrolled.add(el);
      top = kept;
    },
    hidden: false, innerHTML: '', value: '', scrollHeight: 0, clientHeight: 0, clientWidth: 800,
    /** @type {Record<string, string>} */ attrs: {},
    classList: { toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => (on ? classes.add(c) : classes.delete(c)), contains: (/** @type {string} */ c) => classes.has(c) },
    addEventListener(/** @type {string} */ kind, /** @type {(e: any) => void} */ run) { (listeners[kind] ??= []).push(run); },
    fire(/** @type {string} */ kind, e = {}) { for (const run of listeners[kind] ?? []) run(e); },
    setAttribute(/** @type {string} */ k, /** @type {string} */ v) { this.attrs[k] = v; },
    getAttribute(/** @type {string} */ k) { return this.attrs[k] ?? null; },
    closest: () => null,
    focus() { focused.push(el); },
    insertAdjacentHTML(/** @type {string} */ _where, /** @type {string} */ html) { this.innerHTML += html; },
  };
  return Object.assign(el, extra);
}

/**
 * The Notepad's parts around a page, its views wired up; `page` is the page shown. `stacked`: Split one over the
 * other, the Markdown with half the room it has alone.
 */
function notepad(page, { stacked = false } = {}) {
  const buttons = Object.values(MD_VIEW).map(view => fakeEl({ attrs: { 'data-md-view': view } }));
  for (const b of buttons) b.closest = () => b;
  /** What's selected on the page: collapsed is a caret, not words dragged over. */
  const selection = { isCollapsed: true };
  const preview = fakeEl({ ownerDocument: { getSelection: () => selection } });
  const area = fakeEl();
  if (stacked) Object.defineProperty(area, 'clientHeight', { get: () => (preview.hidden ? 200 : 100) });
  const parts = { body: fakeEl(), area, preview, bar: fakeEl({ innerHTML: '<button>Bold</button>', querySelectorAll: () => buttons }) };
  /** @type {string[]} */
  const opened = [];
  /** The Rich view's editor (js/notepadrich.js): what it was asked to show, and whether it's on. */
  const rich = {
    /** @type {[string, number][]} */ shown: [], on: false,
    show(/** @type {string} */ text, /** @type {number} */ caret, /** @type {unknown} */ shownPage) { this.shown.push([text, caret]); this.page = shownPage; this.on = true; },
    /** @type {unknown} */ page: null,
    off() { this.on = false; },
    focus() { focused.push(rich); },
  };
  const views = padPreview(/** @type {any} */ ({
    rich, page: () => page,
    ...parts,
    view: () => mdViewOf(page),
    setView: (/** @type {string} */ view) => { setMdView(page, view); views.refresh(); },
    openUrl: (/** @type {string} */ url) => opened.push(url),
  }));
  parts.area.value = page.text;
  return { ...parts, buttons, views, opened, rich, selection };
}

test('a Markdown page keeps the view it was set to; unset or unknown, it shows its Markdown', () => {
  assert.equal(mdViewOf({ markdown: true }), MD_VIEW.source);
  for (const view of Object.values(MD_VIEW)) assert.equal(mdViewOf(JSON.parse(JSON.stringify({ markdown: true, mdView: view }))), view);
  assert.equal(mdViewOf({ markdown: true, mdView: 'wysiwyg' }), MD_VIEW.source);
});

test('hiding the Markdown toolbar leaves the page in its view; no page shows Source', () => {
  for (const view of Object.values(MD_VIEW)) assert.equal(mdViewOf({ markdown: false, mdView: view }), view);
  assert.equal(mdViewOf(null), MD_VIEW.source);
});

test('the view switch has Markdown, Split and Source in that order, each an icon with its name in the label alone', () => {
  const html = viewSwitchHtml();
  const words = [...html.matchAll(/aria-label="(Markdown|Split|Source)"/g)].map(m => m[1]);
  assert.deepEqual(words, ['Markdown', 'Split', 'Source']);
  assert.equal(html.match(/<svg /g)?.length, 3);
  assert.equal(html.replace(/<[^>]*>/g, ''), '');
});

test('typing redraws the page once, a moment after the last key, with the last key\'s text', () => {
  /** @type {string[]} */
  const drawn = [];
  /** @type {number[]} */
  const delays = [];
  const drawer = previewDrawer(html => drawn.push(html), { set: (run, ms) => { delays.push(ms); return clock.set(run, ms); }, clear: clock.clear });
  let text = '# A';
  drawer.soon(() => text);
  text = '# AB';
  drawer.soon(() => text);
  assert.equal(drawn.length, 0);
  runTimers();
  assert.deepEqual(drawn, ['<h1>AB</h1>']);
  assert.ok(delays.every(ms => ms === PREVIEW_DELAY_MS));
});

test('drawing now drops a redraw that was waiting', () => {
  /** @type {string[]} */
  const drawn = [];
  const drawer = previewDrawer(html => drawn.push(html), clock);
  drawer.soon(() => 'old');
  drawer.now('**new**');
  runTimers();
  assert.deepEqual(drawn, ['<p><strong>new</strong></p>']);
});

test('the other side scrolls as far through as the one scrolled', () => {
  assert.equal(scrollInStep({ scrollTop: 50, scrollHeight: 200, clientHeight: 100 }, { scrollHeight: 500, clientHeight: 100 }), 200);
  assert.equal(scrollInStep({ scrollTop: 100, scrollHeight: 200, clientHeight: 100 }, { scrollHeight: 300, clientHeight: 100 }), 200);
  assert.equal(scrollInStep({ scrollTop: 0, scrollHeight: 100, clientHeight: 100 }, { scrollHeight: 300, clientHeight: 100 }), 0);
  assert.equal(scrollInStep({ scrollTop: 50, scrollHeight: 200, clientHeight: 100 }, { scrollHeight: 80, clientHeight: 100 }), 0);
});

test('Source: the switch shows, the page as it reads doesn\'t and isn\'t drawn', () => {
  const np = notepad({ markdown: true, text: '# Hi' });
  np.views.refresh();
  assert.equal(np.preview.hidden, true);
  assert.equal(np.preview.innerHTML, '');
  assert.equal(np.buttons[0].getAttribute('aria-pressed'), 'true');
  assert.ok(np.body.classList.contains('md-source'));
});

test('with the Markdown toolbar hidden the switch still shows, and Split stays', () => {
  const np = notepad({ markdown: false, mdView: MD_VIEW.split, text: '# Hi' });
  np.views.refresh();
  assert.equal(np.bar.hidden, false);
  assert.equal(np.preview.hidden, false);
  np.views.focus();
  assert.equal(focused.at(-1), np.area);
});

test('picking Split on the switch keeps it with the page and draws the page beside its Markdown', () => {
  const page = { markdown: true, text: '- [x] done\n- [ ] next' };
  const np = notepad(page);
  np.views.refresh();
  const split = np.buttons.find(b => b.getAttribute('data-md-view') === MD_VIEW.split);
  np.bar.fire('click', { target: split });
  assert.equal(/** @type {any} */ (page).mdView, MD_VIEW.split);
  assert.equal(np.preview.hidden, false);
  assert.equal(np.preview.innerHTML, markdownHtml(page.text));
  assert.match(np.preview.innerHTML, /type="checkbox" disabled checked/);
  assert.ok(np.body.classList.contains('md-split'));
  assert.equal(np.rich.on, false);
  np.views.focus();
  assert.equal(focused.at(-1), np.area);
});

test('typing in Split redraws the page a moment later', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.split, text: 'one' });
  np.views.refresh();
  np.area.value = '## two';
  np.area.fire('input');
  assert.equal(np.preview.innerHTML, '<p>one</p>');
  runTimers();
  assert.equal(np.preview.innerHTML, '<h2>two</h2>');
});

test('typing in Source doesn\'t draw anything', () => {
  const np = notepad({ markdown: true, text: 'one' });
  np.views.refresh();
  np.area.fire('input');
  assert.equal(timers.size, 0);
});

test('Rich: only the page as it reads shows, written in at the caret the Markdown had, and it takes the caret', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.rich, text: '# x' });
  np.area.selectionStart = 2;
  np.views.refresh();
  assert.ok(np.body.classList.contains('md-rich'));
  assert.equal(np.preview.hidden, false);
  assert.deepEqual(np.rich.shown, [['# x', 2]]);
  // Not drawn as a preview over what the editor drew.
  runTimers();
  assert.equal(np.preview.innerHTML, '');
  np.views.focus();
  assert.equal(focused.at(-1), np.rich);
  // Split again: the page is only read there.
  np.bar.fire('click', { target: np.buttons.find(b => b.getAttribute('data-md-view') === MD_VIEW.split) });
  assert.equal(np.rich.on, false);
  assert.equal(np.preview.innerHTML, '<h1>x</h1>');
});

test('in Split, scrolling the Markdown scrolls the page, without scrolling the Markdown back', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.split, text: 'x' });
  np.views.refresh();
  Object.assign(np.area, { scrollHeight: 200, clientHeight: 100 });
  Object.assign(np.preview, { scrollHeight: 300, clientHeight: 100 });
  np.area.scrollTop = 50;
  settle();
  assert.equal(np.preview.scrollTop, 100);
  settle();
  assert.equal(np.area.scrollTop, 50);
});

test('a link in the page as it reads opens in the browser on a click, in Split and in Preview (Rich), not when its words are being selected', () => {
  const page = { markdown: true, mdView: MD_VIEW.split, text: '[docs](https://termilly.com)' };
  const np = notepad(page);
  np.views.refresh();
  const link = fakeEl({ attrs: { 'data-href': 'https://termilly.com' } });
  let prevented = 0;
  const click = (/** @type {object} */ keys) => np.preview.fire('click', { target: { closest: () => link }, preventDefault: () => { prevented++; }, ...keys });
  click({});
  assert.deepEqual(np.opened, ['https://termilly.com']);
  assert.equal(prevented, 1);
  setMdView(page, MD_VIEW.rich);
  np.views.refresh();
  // In Preview a click opens it a moment later, once it's clear it isn't the first of a double-click.
  click({ detail: 1 });
  assert.equal(np.opened.length, 1);
  runTimers();
  assert.deepEqual(np.opened, ['https://termilly.com', 'https://termilly.com'], 'Preview opens it on a plain click too');
  click({ ctrlKey: true, detail: 1 });
  assert.equal(np.opened.length, 3, 'Ctrl+click does at once');
  // A double-click selects a word in it: its second click stops the first one's opening.
  click({ detail: 1 });
  click({ detail: 2 });
  runTimers();
  assert.equal(np.opened.length, 3);
  // Shift+click extends a selection, and a drag over its words ends in a click on it: neither opens it.
  click({ detail: 1, shiftKey: true });
  np.selection.isCollapsed = false;
  click({ detail: 1 });
  runTimers();
  assert.equal(np.opened.length, 3);
});

test('a redraw that makes the page taller or shorter puts it back in step, and never moves the Markdown', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.split, text: 'one' });
  Object.assign(np.area, { scrollHeight: 400, clientHeight: 100 });
  Object.assign(np.preview, { scrollHeight: 400, clientHeight: 100 });
  np.views.refresh({ sourceScroll: 150 });
  settle();
  assert.equal(np.preview.scrollTop, 150);
  // Typing makes the page as it reads shorter: the browser pulls it up, the redraw puts it in step again.
  np.area.value = 'two';
  np.area.fire('input');
  np.preview.scrollHeight = 200;
  np.preview.scrollTop = np.preview.scrollHeight - np.preview.clientHeight; // the browser pulls it up to the end it can scroll to now
  runTimers();
  assert.equal(np.preview.scrollTop, 50);
  settle();
  settle();
  assert.equal(np.area.scrollTop, 150);
  // Taller again: it follows down.
  np.preview.scrollHeight = 700;
  np.area.fire('input');
  runTimers();
  assert.equal(np.preview.scrollTop, 300);
  settle();
  assert.equal(np.area.scrollTop, 150);
});

test('back on a Split page, its Markdown goes where it was left and the page follows it there', () => {
  const page = { markdown: true, mdView: MD_VIEW.split, text: 'x', scroll: 80 };
  const np = notepad(page);
  // Where the Notepad keeps the page's place (js/notepad.js): whatever the text box is scrolled to.
  np.area.addEventListener('scroll', () => { page.scroll = np.area.scrollTop; });
  Object.assign(np.area, { scrollHeight: 300, clientHeight: 100 });
  Object.assign(np.preview, { scrollHeight: 500, clientHeight: 100 });
  np.preview.scrollTop = 400; // where the last page left it
  settle();
  np.area.scrollTop = 0; // the last page's place
  scrolled.clear();
  np.views.refresh({ sourceScroll: page.scroll });
  assert.equal(np.area.scrollTop, 80);
  assert.equal(np.preview.scrollTop, 160);
  settle();
  settle();
  assert.equal(np.area.scrollTop, 80);
  assert.equal(page.scroll, 80);
  assert.equal(np.preview.scrollTop, 160);
});

test('after its own scrolls, the user scrolling the page as it reads still moves the Markdown', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.split, text: 'x' });
  Object.assign(np.area, { scrollHeight: 300, clientHeight: 100 });
  Object.assign(np.preview, { scrollHeight: 300, clientHeight: 100 });
  np.views.refresh({ sourceScroll: 100 });
  settle();
  np.preview.scrollTop = 200;
  settle();
  assert.equal(np.area.scrollTop, 200);
});

test('the view switch goes at the end of the row, after what it already holds', () => {
  const np = notepad({ markdown: true, text: '' });
  assert.ok(np.bar.innerHTML.startsWith('<button>Bold</button>'));
  assert.ok(np.bar.innerHTML.endsWith(viewSwitchHtml()));
});

test('back on a stacked Split page from a Source one, its Markdown goes where it was left near the end', () => {
  const page = { markdown: true, mdView: MD_VIEW.source, text: 'x', scroll: 0 };
  const np = notepad(page, { stacked: true });
  np.area.addEventListener('scroll', () => { page.scroll = np.area.scrollTop; });
  np.area.scrollHeight = 400;
  Object.assign(np.preview, { scrollHeight: 700, clientHeight: 100 });
  np.views.refresh({ sourceScroll: 0 });
  assert.equal(np.preview.hidden, true);
  // The Split page, left 280px down: more than the Markdown can scroll with the whole height to itself (200).
  Object.assign(page, { mdView: MD_VIEW.split, scroll: 280 });
  np.views.refresh({ sourceScroll: page.scroll });
  assert.equal(np.area.scrollTop, 280);
  assert.equal(np.preview.scrollTop, 560);
  settle();
  settle();
  assert.equal(page.scroll, 280);
  assert.equal(np.area.scrollTop, 280);
});
