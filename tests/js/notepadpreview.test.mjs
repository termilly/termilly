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

const { MD_VIEW, mdViewOf } = await import('../../src/Termilly.Desktop/wwwroot/js/notepadviews.js');
const { padPreview, previewDrawer, scrollInStep, viewSwitchHtml, PREVIEW_DELAY_MS } = await import('../../src/Termilly.Desktop/wwwroot/js/notepadpreview.js');
const { markdownHtml } = await import('../../src/Termilly.Desktop/wwwroot/js/markdown.js');

/** An element with just what padPreview uses: its events can be fired. */
function fakeEl(extra = {}) {
  /** @type {Record<string, ((e: any) => void)[]>} */
  const listeners = {};
  const classes = new Set();
  return {
    hidden: false, innerHTML: '', value: '', scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientWidth: 800,
    /** @type {Record<string, string>} */ attrs: {},
    classList: { toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => (on ? classes.add(c) : classes.delete(c)), contains: (/** @type {string} */ c) => classes.has(c) },
    addEventListener(/** @type {string} */ kind, /** @type {(e: any) => void} */ run) { (listeners[kind] ??= []).push(run); },
    fire(/** @type {string} */ kind, e = {}) { for (const run of listeners[kind] ?? []) run(e); },
    setAttribute(/** @type {string} */ k, /** @type {string} */ v) { this.attrs[k] = v; },
    getAttribute(/** @type {string} */ k) { return this.attrs[k] ?? null; },
    closest: () => null,
    ...extra,
  };
}

/** The Notepad's parts around a page, its views wired up; `page` is the page shown. */
function notepad(page) {
  const buttons = Object.values(MD_VIEW).map(view => fakeEl({ attrs: { 'data-md-view': view } }));
  for (const b of buttons) b.closest = () => b;
  const parts = { body: fakeEl(), area: fakeEl(), preview: fakeEl(), bar: fakeEl({ querySelectorAll: () => buttons }) };
  /** @type {string[]} */
  const opened = [];
  const views = padPreview(/** @type {any} */ ({
    ...parts,
    markdown: () => !!page.markdown, view: () => mdViewOf(page),
    setView: (/** @type {string} */ view) => { page.mdView = view; views.refresh(); },
    openUrl: (/** @type {string} */ url) => opened.push(url),
  }));
  parts.area.value = page.text;
  return { ...parts, buttons, views, opened };
}

test('a Markdown page keeps the view it was set to; unset or unknown, it shows its Markdown', () => {
  assert.equal(mdViewOf({ markdown: true }), MD_VIEW.source);
  for (const view of Object.values(MD_VIEW)) assert.equal(mdViewOf(JSON.parse(JSON.stringify({ markdown: true, mdView: view }))), view);
  assert.equal(mdViewOf({ markdown: true, mdView: 'wysiwyg' }), MD_VIEW.source);
});

test('a page that isn\'t Markdown always shows its text, whatever view it kept', () => {
  assert.equal(mdViewOf({ markdown: false, mdView: MD_VIEW.split }), MD_VIEW.source);
  assert.equal(mdViewOf(null), MD_VIEW.source);
});

test('the view switch has Source, Split and Preview, each with its icon', () => {
  const html = viewSwitchHtml();
  for (const word of ['Source', 'Split', 'Preview']) assert.match(html, new RegExp(`>${word}</span>`));
  assert.equal(html.match(/<svg /g)?.length, 3);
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
  assert.equal(np.bar.hidden, false);
  assert.equal(np.preview.hidden, true);
  assert.equal(np.preview.innerHTML, '');
  assert.equal(np.buttons[0].getAttribute('aria-pressed'), 'true');
  assert.ok(np.body.classList.contains('md-source'));
});

test('a page that isn\'t Markdown has no switch and no preview', () => {
  const np = notepad({ markdown: false, mdView: MD_VIEW.split, text: '# Hi' });
  np.views.refresh();
  assert.equal(np.bar.hidden, true);
  assert.equal(np.preview.hidden, true);
  assert.equal(np.views.focusTarget(), np.area);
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
  assert.equal(np.views.focusTarget(), np.area);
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

test('Preview: only the page as it reads shows, and it takes the caret', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.rich, text: 'x' });
  np.views.refresh();
  assert.ok(np.body.classList.contains('md-rich'));
  assert.equal(np.preview.hidden, false);
  assert.equal(np.views.focusTarget(), np.preview);
});

test('in Split, scrolling the Markdown scrolls the page, without scrolling the Markdown back', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.split, text: 'x' });
  np.views.refresh();
  Object.assign(np.area, { scrollTop: 50, scrollHeight: 200, clientHeight: 100 });
  Object.assign(np.preview, { scrollHeight: 300, clientHeight: 100 });
  np.area.fire('scroll');
  assert.equal(np.preview.scrollTop, 100);
  np.preview.fire('scroll');
  assert.equal(np.area.scrollTop, 50);
});

test('a link in the page as it reads opens in the browser', () => {
  const np = notepad({ markdown: true, mdView: MD_VIEW.rich, text: '[docs](https://termilly.com)' });
  np.views.refresh();
  const link = fakeEl({ attrs: { 'data-href': 'https://termilly.com' } });
  let prevented = false;
  np.preview.fire('click', { target: { closest: () => link }, preventDefault: () => { prevented = true; } });
  assert.deepEqual(np.opened, ['https://termilly.com']);
  assert.ok(prevented);
});
