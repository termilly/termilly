// @ts-check
// Tests for a press on a panel's title bar on Windows (js/panes.js wireDragOut), where a drag holds the pointer: what's
// pressed there gets no click then, so a button there never starts one.
// Run with: node --test tests/js/panelpress.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

/** @type {any} */ (globalThis.window).chrome = { webview: { addEventListener() {}, postMessage() {}, hostObjects: {} } };

const { wireDragOut } = await import('../../src/Termilly.Desktop/wwwroot/js/panes.js');

test('a press on a panel’s title bar drags it, and one on a button there, also one by its role, does not', () => {
  const header = globalThis.document.createElement('div'), panel = globalThis.document.createElement('div');
  /** @type {any[]} */
  const presses = [];
  /** @type {any} */ (header).addEventListener = (/** @type {string} */ type, /** @type {any} */ tell) => { if (type === 'pointerdown') presses.push(tell); };
  wireDragOut(header, panel, /** @type {any} */ ({ still: () => false }));
  const isHeld = (/** @type {string} */ on) => {
    let held = false;
    const target = { closest: (/** @type {string} */ selector) => (selector.split(', ').includes(on) ? {} : null) };
    // Holding the press back is what keeps the click from what's under it.
    for (const press of presses) {
      try { press({ button: 0, target, preventDefault: () => { held = true; } }); } catch { /* the page stub has no focus and no drag */ }
    }
    return held;
  };
  assert.deepEqual([isHeld('div'), isHeld('button'), isHeld('[role="button"]')], [true, false, false]);
});
