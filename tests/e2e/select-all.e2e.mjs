// Covers: js/termselect.js js/termclipboard.js js/compact.js css/statusbar.css
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

/** One line of a card's text: 12 characters, so a box 12 characters wide shows one per row. */
const words = prefix => [`${prefix}1 aaaaaaaa`, `${prefix}2 bbbbbbbb`, `${prefix}3 cccccccc`, `${prefix}4 dddddddd`];
/** The rows a scroll box shows: two of four, scrolled down by one. */
const ROW_PX = 20;

test('Select all in a card copies only the rows its question and context show, at wrapped lines', async () => {
  const app = await startApp({ name: 'select-all' });
  let failed = true;
  try {
    await app.waitFor('.xterm');
    await skipTour(app);
    const copied = await app.eval(async (t, question, context, rowPx) => {
      const { cardHtml } = await t.import('compactcard.js');
      const { selectInSight } = await t.import('termselect.js');
      const doc = globalThis.document;
      // The card as the feed draws it, wholly in sight: its question (bare text) and its one context entry each wrap
      // into four rows, and their own scroll boxes show the middle two.
      const style = doc.createElement('style');
      style.textContent = `.sa-test .cv-feed { height: 400px; font: 16px/${rowPx}px monospace; }
        .sa-test .cv-question, .sa-test .cv-context { max-height: ${2 * rowPx}px; width: 12ch; padding: 0; scrollbar-width: none; white-space: pre-wrap; }
        .sa-test ::-webkit-scrollbar { display: none; }`;
      const view = doc.createElement('div');
      view.className = 'sa-test';
      view.style.cssText = 'position: fixed; top: 0; left: 0; width: 400px; z-index: 9999;';
      const menu = { title: question.join(' '), context: [context.join(' ')], choices: [{ key: '1', label: 'Yes', detail: '' }] };
      view.innerHTML = `<div class="cv-feed">${cardHtml(menu, 'Codex', { open: 'cv-open', preview: 'cv-preview' })}</div>`;
      doc.head.append(style);
      doc.body.append(view);
      const feed = view.querySelector('.cv-feed');
      for (const box of view.querySelectorAll('.cv-question, .cv-context')) box.scrollTop = rowPx;
      selectInSight(feed);
      // What the right-click menu's Copy takes (termclipboard.js: the selection's text).
      const text = doc.getSelection().toString();
      // A new selection by mouse makes the hidden rows selectable again, joined back as they were drawn.
      feed.dispatchEvent(new globalThis.MouseEvent('mousedown', { bubbles: true, button: 0 }));
      const restored = feed.querySelectorAll('.out-of-sight').length === 0 && feed.querySelector('.cv-question').childNodes.length === 1;
      view.remove();
      style.remove();
      return { text, restored };
    }, words('q'), words('c'), ROW_PX);
    const shown = copied.text.split(/\s+/).filter(Boolean);
    assert.deepEqual(shown.slice(0, 8), ['q2', 'bbbbbbbb', 'q3', 'cccccccc', 'c2', 'bbbbbbbb', 'c3', 'cccccccc']);
    // The choices and buttons under the context are in sight; none of the hidden rows are.
    for (const hidden of ['q1', 'q4', 'c1', 'c4', 'aaaaaaaa', 'dddddddd']) assert.ok(!shown.includes(hidden), `${hidden} was copied: ${copied.text}`);
    assert.ok(copied.restored, 'the hidden rows are selectable again after a new selection');
    failed = false;
  } finally {
    await app.stop({ failed });
  }
});
