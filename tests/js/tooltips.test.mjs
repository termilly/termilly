// Tests for Termilly's own tooltips (src/Termilly.Desktop/wwwroot/js/tooltips.js): the toolbar's buttons have none.
// Run with: node --test tests/js/tooltips.test.mjs
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const page = /** @type {any} */ (globalThis.document);
/** @type {Record<string, (e: any) => void>} */
const heard = {};
page.addEventListener = (/** @type {string} */ type, /** @type {any} */ fn) => { heard[type] = fn; };
page.defaultView = { setTimeout: (/** @type {any} */ fn, /** @type {number} */ ms) => setTimeout(fn, ms), clearTimeout, addEventListener() {}, innerWidth: 1200, innerHeight: 800 };
await import('../../src/Termilly.Desktop/wwwroot/js/tooltips.js');

const RESTED_MS = 1000;
const tip = () => made.find((/** @type {any} */ el) => el.className === 'tip');

/** A button with a tooltip, in the toolbar or not. @param {string} title @param {boolean} inToolbar */
function buttonWith(title, inToolbar) {
  const button = page.createElement('button');
  Object.assign(button, {
    attrs: { title }, isConnected: true, hasAttribute: (/** @type {string} */ name) => name in button.attrs, removeAttribute: (/** @type {string} */ name) => { delete button.attrs[name]; },
    closest: (/** @type {string} */ sel) => (sel === '.toolbar' ? (inToolbar ? page.body : null) : button),
  });
  return button;
}
/** @param {any} button */
function restOn(button) {
  heard.mouseover({ target: button });
  mock.timers.tick(RESTED_MS);
}

test('a button outside the toolbar shows its tooltip', () => {
  restOn(buttonWith('Hide workspaces', false));
  assert.equal(tip().hidden, false);
});

test('a toolbar button shows none, neither Termilly’s nor the browser’s, and keeps its name', () => {
  const button = buttonWith('Notepad (Ctrl+Shift+M)', true);
  restOn(button);
  assert.equal(tip().hidden, true);
  assert.equal(button.attrs.title, undefined, 'the browser has nothing to show');
  assert.deepEqual([button.dataset.tip, button.attrs['aria-label']], ['Notepad (Ctrl+Shift+M)', 'Notepad (Ctrl+Shift+M)']);
});
