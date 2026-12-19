// The Chat view's empty prompt box with the app zoomed in: its placeholder keeps to the box, so it doesn't scroll sideways.
// Run with: npm run e2e (on Linux, under Xvfb).
// Covers: css/statusbar.css js/compactcomposer.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour } from './gitsteps.mjs';

test('an empty prompt box has no sideways scrollbar at any zoom', async () => {
  const app = await startApp({ name: 'prompt-box-zoom' });
  let failed = true;
  try {
    await app.waitFor('.pane .xterm');
    await skipTour(app);
    const found = await app.eval(async t => {
      const { COMPOSER_HTML } = await t.import('compactcomposer.js');
      const { updateSettings } = await t.import('preferences.js');
      const view = globalThis.document.createElement('div');
      view.className = 'compact-view';
      view.innerHTML = COMPOSER_HTML;
      t.$('.ws-layer.active .pane-body').append(view);
      const input = view.querySelector('.cv-input');
      const zoomed = async percent => {
        updateSettings('interface', { zoom: percent });
        for (let tries = 0; tries < 100; tries++) {
          if (Math.abs(globalThis.devicePixelRatio - start * percent / 100) < 0.01) return;
          await new Promise(r => setTimeout(r, 25));
        }
        throw new Error(`the app never got to ${percent}%`);
      };
      const start = globalThis.devicePixelRatio;
      const sideways = [];
      for (const percent of [100, 110, 140, 200]) {
        await zoomed(percent);
        for (const hint of ['Message Claude', 'run the whole suite again and tell me what fails '.repeat(5)]) {
          for (let width = 300; width < 640; width += 20) {
            view.style.width = `${width}px`;
            input.placeholder = hint;
            // Emptied after a long text, as once a prompt is sent: the box is laid out again for its placeholder.
            input.value = 'typed words '.repeat(30);
            void input.offsetHeight;
            input.value = '';
            if (input.offsetHeight > input.clientHeight || input.scrollWidth > input.clientWidth) sideways.push(`${percent}% ${width}px`);
          }
        }
      }
      return sideways;
    });
    assert.deepEqual(found, []);
    failed = false;
  } finally { await app.stop({ failed }); }
});
