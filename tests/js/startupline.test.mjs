// The start-up screen on Linux and macOS (js/loader.js, js/startupline.js): the mark over a line that fills a step
// further as the start gets on, with no words.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const LOADER_SCRIPT = fileURLToPath(new URL('../../src/Termilly.Desktop/wwwroot/js/loader.js', import.meta.url));

/** A loader element as index.html has it: the mark and the line's fill. */
function fakeLoader() {
  const fill = { style: { width: '' } };
  const loader = {
    hidden: true, removed: false, timer: /** @type {unknown} */ (undefined), fill,
    querySelector: (/** @type {string} */ selector) => {
      if (selector === 'img') return { srcset: '' };
      if (selector === '.loader-fill') return fill;
      throw new Error(`the loader has no ${selector}`);
    },
    addEventListener() {},
    remove() { loader.removed = true; },
  };
  return loader;
}

test('the loader starts with the line at the window step and types nothing', () => {
  const loader = fakeLoader();
  const timers = [];
  vm.runInNewContext(fs.readFileSync(LOADER_SCRIPT, 'utf8'), {
    window: {},
    document: { getElementById: () => loader, documentElement: { dataset: {} } },
    setTimeout: (/** @type {() => void} */ run, /** @type {number} */ ms) => timers.push({ run, ms }),
    clearTimeout() {},
  });
  assert.equal(loader.hidden, false);
  assert.equal(loader.fill.style.width, '15%');
  // Only the longest-shown timer is left: nothing is typed a letter at a time.
  assert.equal(timers.length, 1);
  timers[0].run();
  assert.equal(loader.removed, true);
});

test('the page fills the line a step further, never back, and takes the screen away at the end', async () => {
  const loader = fakeLoader();
  const cleared = [];
  globalThis.document = /** @type {any} */ ({ getElementById: () => loader });
  globalThis.clearTimeout = /** @type {any} */ ((/** @type {unknown} */ timer) => cleared.push(timer));
  loader.timer = 7;
  const { showStartupLine, endStartupScreen } = await import('../../src/Termilly.Desktop/wwwroot/js/startupline.js');
  showStartupLine(40);
  assert.equal(loader.fill.style.width, '40%');
  showStartupLine(15);
  assert.equal(loader.fill.style.width, '40%');
  showStartupLine(70);
  assert.equal(loader.fill.style.width, '70%');
  endStartupScreen();
  assert.equal(loader.removed, true);
  assert.deepEqual(cleared, [7]);
});

test('on Windows, where the window draws the screen itself, the page has no loader to fill', async () => {
  globalThis.document = /** @type {any} */ ({ getElementById: () => null });
  const { showStartupLine, endStartupScreen } = await import('../../src/Termilly.Desktop/wwwroot/js/startupline.js');
  showStartupLine(40);
  endStartupScreen();
});
