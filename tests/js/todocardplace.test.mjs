// @ts-check
// Where Implement's card opens: a task page's Implement button is at the bottom of the window, so the card goes above it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const { openImplementCard } = await import('../../src/Termilly.Desktop/wwwroot/js/todocard.js');
const { closeAll } = await import('../../src/Termilly.Desktop/wwwroot/js/popups.js');

const WINDOW = { innerWidth: 1200, innerHeight: 800 };
const EMPTY = 2;
const BUTTON_HEIGHT = 24;
const PLAN = /** @type {any} */ ({ agent: 'claude', reviewers: [], rounds: 1, run: 'terminal' });

/**
 * Opens the card at a button `top` px down the window. The card is `height` px once its rows are in, as on a page.
 * @param {number} top
 * @param {() => number} height
 */
function cardAt(top, height) {
  Object.assign(globalThis.window, WINDOW);
  const button = /** @type {any} */ (globalThis.document.createElement('button'));
  Object.assign(button, { nodeType: 1, isConnected: true });
  button.getBoundingClientRect = () => ({ left: 900, right: 1000, top, bottom: top + BUTTON_HEIGHT });
  const create = globalThis.document.createElement;
  globalThis.document.createElement = /** @type {any} */ ((/** @type {string} */ tag) => {
    const el = /** @type {any} */ (create(tag));
    Object.defineProperties(el, { offsetWidth: { value: 340 }, offsetHeight: { get: () => (el.innerHTML ? height() : EMPTY) } });
    return el;
  });
  try {
    openImplementCard(button, { title: 'A task', plan: PLAN, agents: ['claude'], reviewers: [], keep: false, start: () => {} });
  } finally {
    globalThis.document.createElement = create;
  }
  return made.findLast(el => el.className === 'popover td-card');
}

test('at the bottom of the window the whole card is above its button', () => {
  const card = cardAt(760, () => 220);
  const top = parseInt(card.style.top, 10);
  assert.ok(top > 0 && top + 220 <= 760, `the card is at ${card.style.top}`);
  closeAll();
});

test('with room under the button the card opens below it', () => {
  const card = cardAt(100, () => 220);
  assert.ok(parseInt(card.style.top, 10) >= 100 + BUTTON_HEIGHT, `the card is at ${card.style.top}`);
  closeAll();
});

test('a card that grows stays above its button', () => {
  let height = 220;
  const card = cardAt(760, () => height);
  height = 300;
  const control = { dataset: { card: 'run', run: 'silent' } };
  card.dispatch('click', { target: { closest: (/** @type {string} */ sel) => (sel === '[data-card]' ? control : null) } });
  assert.ok(parseInt(card.style.top, 10) + 300 <= 760, `the card is at ${card.style.top}`);
  closeAll();
});
