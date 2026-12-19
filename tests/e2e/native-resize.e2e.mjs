// Covers: js/scrollkeep.js js/terminalfit.js js/terminals.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

test('Native keeps the same text or follows the end through resize and agent redraw', async () => {
  const app = await startApp({ name: 'native-resize' });
  try {
    await app.waitFor('.pane .xterm');
    await skipTour(app);
    const result = await app.eval(async t => {
      const { focusedTab } = await t.import('panes.js');
      const { scheduleFit } = await t.import('terminals.js');
      const tab = focusedTab();
      const { term, body } = tab.view;
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const write = text => new Promise(resolve => term.write(text, resolve));
      const buffer = term.buffer.normal;
      const row = () => buffer.getLine(buffer.viewportY).translateToString(true);
      const atEnd = () => buffer.viewportY === buffer.baseY;
      const width = body.clientWidth;
      const resize = async px => {
        body.style.setProperty('width', px + 'px', 'important');
        scheduleFit();
        await wait(450); // includes the deferred reflow and the shell's repaint
      };
      const narrow = Math.floor(width / 2);
      const text = Array.from({ length: 600 }, (_, i) => ('line ' + i + ' ').padEnd(Math.floor(term.cols * 0.75), 'x')).join('\r\n');
      await write('\r\n' + text + '\r\n');
      await wait(100);
      // Rewrapping doubles the row number, beyond the old scrollbar's range.
      const oldEnd = buffer.baseY;
      term.scrollToLine(oldEnd - 100);
      const original = row();
      await resize(narrow);
      const narrowed = row();
      const pastOldEnd = buffer.viewportY > oldEnd;
      term.scrollLines(1); // a continuation row that disappears on widening
      const wrapped = buffer.getLine(buffer.viewportY).isWrapped;
      await resize(width);
      const widened = row();
      term.scrollToBottom();
      await resize(narrow);
      const bottomNarrow = atEnd();
      await resize(width);
      const bottomWide = atEnd();

      // Some agents clear the normal buffer and print their history again in chunks.
      tab.agent = { source: 'hooks', kind: 'codex', state: 'idle' };
      term.scrollToLine(Math.floor(buffer.baseY / 2));
      term.resize(term.cols, term.rows - 1);
      const position = buffer.viewportY / buffer.baseY;
      await write('\x1b[3J\x1b[H\x1b[2J');
      await write(text);
      await wait(500);
      const drift = Math.abs(buffer.viewportY - Math.round(position * buffer.baseY));
      return { original, narrowed, pastOldEnd, wrapped, widened, bottomNarrow, bottomWide, drift };
    });
    assert.ok(result.pastOldEnd);
    assert.ok(result.narrowed && result.original.startsWith(result.narrowed));
    assert.ok(result.wrapped);
    assert.equal(result.widened, result.original);
    assert.ok(result.bottomNarrow && result.bottomWide);
    assert.ok(result.drift <= 1, 'the redraw kept the scrollbar within one row');
  } finally {
    await app.stop();
  }
});
