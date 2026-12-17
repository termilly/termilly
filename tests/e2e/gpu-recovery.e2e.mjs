// Covers: js/gpu.js js/gpuatlas.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

test('Native rebuilds shared glyph pixels after a fast WebGL restart', async context => {
  const app = await startApp({ name: 'gpu-recovery' });
  try {
    await app.waitFor('.pane .xterm');
    await skipTour(app);
    const result = await app.eval(async t => {
      const { state } = await t.import('store.js');
      const { splitFocused } = await t.import('panes.js');
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const renderer = term => term._core._renderService._renderer.value;
      const atlas = term => renderer(term)._charAtlas;
      splitFocused('row');
      await wait(1500);
      const terms = [...state.tabs.values()].map(tab => tab.view.term);
      const extensions = terms.map(term => renderer(term)._gl?.getExtension('WEBGL_lose_context'));
      if (extensions.some(ext => !ext)) return null;
      const pattern = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0, Math.min(...terms.map(term => term.cols)));
      const text = '\x1b[?1049h\x1b[2J\x1b[H\x1b[?25l' + pattern;
      await Promise.all(terms.map(term => new Promise(resolve => term.write(text, resolve))));
      await wait(150);
      const old = atlas(terms[0]);
      const shared = terms.every(term => atlas(term) === old);
      // Lose only these test contexts. Simulate the GPU process taking the
      // shared 2D backing store with it, leaving the glyph lookup table intact.
      for (const ext of extensions) ext.loseContext();
      await wait(100);
      for (const page of old.pages) page.ctx.clearRect(0, 0, page.canvas.width, page.canvas.height);
      for (const ext of extensions) ext.restoreContext();
      for (let i = 0; i < 40 && terms.some(term => atlas(term) === old); i++) await wait(50);
      await wait(150);
      const ink = term => atlas(term)?.pages.some(page => {
        const { width, height } = page.canvas;
        return page.ctx.getImageData(0, 0, width, height).data.some(pixel => pixel !== 0);
      });
      return {
        shared,
        intact: terms.every(term => term.buffer.active.getLine(0).translateToString(true) === pattern),
        rebuilt: terms.every(term => atlas(term) !== old && ink(term)),
      };
    });
    if (!result) return context.skip('Needs WebGL with WEBGL_lose_context');
    assert.equal(result.shared, true);
    assert.equal(result.intact, true);
    assert.equal(result.rebuilt, true);
  } finally {
    await app.stop();
  }
});
