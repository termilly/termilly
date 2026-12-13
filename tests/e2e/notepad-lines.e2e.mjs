// @ts-check
// Whole lines in the Notepad's text box (js/notepadview.js, js/notepadlines.js): the caret's line mark never shows
// outside the box (scrolled above it, it showed over the toolbar), and a click on the left margin selects the line
// there, all its wrapped rows and its line break, a drag from there every line it passes. With line numbers and without.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/notepadview.js js/notepadlines.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

/** A short line, one long enough to wrap, then many so the box scrolls. */
const LONG = `two ${'is long enough to wrap in the box '.repeat(12)}end`;
const TEXT = ['one', LONG, 'three', ...Array.from({ length: 80 }, (_, i) => `line ${i + 4}`)].join('\n');

let app;
let failed = false;
test.after(async () => { await app?.stop({ failed }); });

/** A test that keeps a screenshot of the moment it fails. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/**
 * Presses the mouse on the box's left margin at a line (from 0), moves it to another, and lets go: what's selected then.
 * @param {number} from @param {number} to @param {boolean} numbers whether line numbers show
 */
const marginDrag = (from, to, numbers) => app.eval((t, from, to, numbers) => {
  const area = t.$('.np-text');
  const { tops, heights } = area.__lines();
  const box = area.getBoundingClientRect();
  const style = globalThis.getComputedStyle(area);
  const x = box.left + (numbers ? 6 : 3);
  const y = line => box.top + parseFloat(style.paddingTop) + tops[line] + Math.min(heights[line] - 2, 30) - area.scrollTop;
  const fire = (el, type, line) => el.dispatchEvent(new globalThis.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, clientX: x, clientY: y(line) }));
  fire(area, 'mousedown', from);
  fire(area.ownerDocument, 'mousemove', to);
  fire(area.ownerDocument, 'mouseup', to);
  return area.value.slice(area.selectionStart, area.selectionEnd);
}, from, to, numbers);

test.before(async () => {
  app = await startApp({ name: 'notepad-lines' });
  await app.waitFor('.xterm');
  await app.eval(async (t, text) => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.uiState, { tourSeen: true });
    const tour = await t.import('tour.js');
    if (tour.tourActive()) tour.stopTour();
    if (t.$('.notepad-panel')?.hidden) t.click('#notepad-button');
    t.fromHost('notepad:opened', { requestId: null, path: '/tmp/lines.txt', text });
    await t.waitFor('.np-tabs .pv-tab.on', { text: 'lines.txt' });
  }, TEXT);
  // Where each line's rows are, as the view measured them (the test reads them back for its pointer).
  await app.eval(t => {
    const area = t.$('.np-text');
    area.__lines = () => {
      const kids = [];
      const m = globalThis.document.createElement('div');
      const style = globalThis.getComputedStyle(area);
      Object.assign(m.style, { position: 'absolute', visibility: 'hidden', width: `${area.clientWidth}px`, font: style.font, whiteSpace: style.whiteSpace, overflowWrap: style.overflowWrap, padding: style.padding, boxSizing: 'border-box', tabSize: style.tabSize });
      m.innerHTML = area.value.split('\n').map(l => `<div>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;') || ' '}</div>`).join('');
      area.parentElement.append(m);
      for (const k of m.children) kids.push(k);
      const first = kids[0].offsetTop;
      const out = { tops: kids.map(k => k.offsetTop - first), heights: kids.map(k => k.offsetHeight) };
      m.remove();
      return out;
    };
  });
});

step('the caret line mark never shows above the box: scrolled out of sight it goes, scrolled back it returns', async () => {
  await app.eval(t => { t.$('[data-np="highlight"]').click(); });
  const seen = await app.eval(async t => {
    const area = t.$('.np-text');
    const band = t.$('.np-band');
    const frame = () => new Promise(r => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r)));
    area.focus();
    area.setSelectionRange(0, 0);
    area.scrollTop = 0;
    area.dispatchEvent(new globalThis.Event('scroll'));
    await frame();
    const atTop = !band.hidden;
    area.scrollTop = 400;
    area.dispatchEvent(new globalThis.Event('scroll'));
    await frame();
    const scrolled = band.hidden;
    area.scrollTop = 0;
    area.dispatchEvent(new globalThis.Event('scroll'));
    await frame();
    return { atTop, scrolled, back: !band.hidden };
  });
  assert.deepEqual(seen, { atTop: true, scrolled: true, back: true });
});

step('a click on the left margin selects the whole line there: a wrapped one with all its rows', async () => {
  assert.ok((await app.eval(t => t.$('.np-text').__lines().heights[1] > t.$('.np-text').__lines().heights[0] * 2)), 'the second line wraps');
  assert.equal(await marginDrag(1, 1, false), `${LONG}\n`);
  assert.equal(await marginDrag(0, 0, false), 'one\n');
});

step('a drag on the margin selects every line it passes, down or up', async () => {
  assert.equal(await marginDrag(0, 2, false), `one\n${LONG}\nthree\n`);
  assert.equal(await marginDrag(2, 1, false), `${LONG}\nthree\n`);
  assert.equal(await app.eval(t => t.$('.np-text').selectionDirection), 'backward');
});

step('with line numbers, a click on a number selects its line', async () => {
  await app.eval(t => { t.$('[data-np="numbers"]').click(); });
  await app.eval(() => new Promise(r => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r))));
  assert.equal(await marginDrag(2, 2, true), 'three\n');
  // Let go past the box: the page keeps the lines, as it keeps any selection (shown again, they're selected).
  const kept = await app.eval(async t => {
    const { notepadPages } = await t.import('notepad.js');
    const { state } = await t.import('store.js');
    const page = notepadPages().find(p => p.id === state.notepad.activeId);
    return page.text.slice(page.caret, page.caretEnd);
  });
  assert.equal(kept, 'three\n');
  await app.screenshot('notepad-lines');
});

step('a click in the text still places the caret, selecting nothing', async () => {
  const chosen = await app.eval(t => {
    const area = t.$('.np-text');
    const box = area.getBoundingClientRect();
    area.setSelectionRange(0, 0);
    const down = new globalThis.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: box.left + box.width / 2, clientY: box.top + 12 });
    area.dispatchEvent(down);
    return { prevented: down.defaultPrevented, selected: area.selectionEnd - area.selectionStart };
  });
  assert.deepEqual(chosen, { prevented: false, selected: 0 });
});
