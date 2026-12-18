// Tests for the keys of the Chat's question card (src/Termilly.Desktop/wwwroot/js/compactcardkeys.js): Up and Down
// along its choices and a question's Next or Submit, Enter on the one they're on, a choice's number.
// Run with: node --test tests/js/compactcardkeys.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { cardKey } = await import('../../src/Termilly.Desktop/wwwroot/js/compactcardkeys.js');

/**
 * A card's button: a choice with its key, or the step's (Next, Submit).
 * @param {{ choice?: string, step?: boolean, picked?: boolean }} b
 */
function button({ choice, step = false, picked = false }) {
  const classes = new Set(picked ? ['picked'] : []);
  return {
    dataset: { ...(choice === undefined ? {} : { choice }), ...(step ? { step: '' } : {}) },
    classList: { contains: (/** @type {string} */ c) => classes.has(c), toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => (on ? classes.add(c) : classes.delete(c)) },
    matches: (/** @type {string} */ selector) => selector === '[data-choice]' && choice !== undefined,
    setAttribute() {},
  };
}

/** A view with a card of these buttons, for menu "m1". @param {ReturnType<typeof button>[]} buttons */
const viewWith = buttons => /** @type {any} */ ({ querySelector: () => ({ dataset: { menu: 'm1' }, querySelectorAll: () => buttons }) });

/** A key from the prompt box. @param {string} key */
const keyEvent = key => /** @type {any} */ ({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, preventDefault() {} });

test('Down past the last choice reaches Next, and Enter there presses it', () => {
  const buttons = [button({ choice: '1', picked: true }), button({ choice: '2' }), button({ step: true })];
  const view = viewWith(buttons);
  /** @type {string[]} */
  const done = [];
  const press = (/** @type {string} */ key) => done.push(`pick ${key}`);
  const goOn = (/** @type {string} */ menu) => done.push(`go on ${menu}`);
  cardKey(view, keyEvent('ArrowDown'), press, undefined, goOn);
  cardKey(view, keyEvent('ArrowDown'), press, undefined, goOn);
  assert.ok(buttons[2].classList.contains('keyed'));
  assert.ok(cardKey(view, keyEvent('Enter'), press, undefined, goOn));
  assert.deepEqual(done, ['go on m1']);
});

test('a choice\'s number and Enter on a choice pick it, as before', () => {
  const view = viewWith([button({ choice: '1', picked: true }), button({ choice: '2' }), button({ step: true })]);
  /** @type {string[]} */
  const picked = [];
  cardKey(view, keyEvent('2'), key => picked.push(key));
  cardKey(view, keyEvent('Enter'), key => picked.push(key));
  assert.deepEqual(picked, ['2', '1']);
});

test('a card with no choices leaves the keys to the prompt box', () => {
  assert.equal(cardKey(viewWith([button({ step: true })]), keyEvent('Enter'), () => {}), false);
});
