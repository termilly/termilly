// Tests for steppedvalue.js and settings/steppers.js: a number box with minus and plus buttons (Settings › Appearance ›
// Layout › Corner radius) steps to whole steps inside its range, keeps what's typed in range, and saves its setting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepped, typed } from '../../src/Termilly.Desktop/wwwroot/js/steppedvalue.js';
import { stepClicked, stepTyped, syncSteppers } from '../../src/Termilly.Desktop/wwwroot/js/settings/steppers.js';
import { SETTING_VALUES } from '../../src/Termilly.Desktop/wwwroot/js/constants.js';

const RANGE = { min: 0, max: 200, step: 10 };
const UP = 1;
const DOWN = -1;
const KEY = 'interface.cornerRadius';

test('a step moves by one step', () => {
  assert.equal(stepped(100, UP, RANGE), 110);
  assert.equal(stepped(100, DOWN, RANGE), 90);
});

test('a step from between two steps lands on the next whole step', () => {
  assert.equal(stepped(95, UP, RANGE), 100);
  assert.equal(stepped(95, DOWN, RANGE), 90);
});

test('a step stops at the ends of the range', () => {
  assert.equal(stepped(200, UP, RANGE), 200);
  assert.equal(stepped(0, DOWN, RANGE), 0);
  assert.equal(stepped(5, DOWN, RANGE), 0);
});

test('what is typed is rounded and kept in range', () => {
  assert.equal(typed('137.6', 100, RANGE), 138);
  assert.equal(typed(' 40 ', 100, RANGE), 40);
  assert.equal(typed('900', 100, RANGE), 200);
  assert.equal(typed('-5', 100, RANGE), 0);
});

test('text that is not a number keeps the value', () => {
  assert.equal(typed('', 70, RANGE), 70);
  assert.equal(typed('round', 70, RANGE), 70);
});

test('the corner radius setting goes from square to twice as round in steps of ten', () => {
  assert.deepEqual({ ...SETTING_VALUES.cornerRadius }, { min: 0, max: 200, default: 100, step: 10 });
});

/** A stepper's number box, enough of one for steppers.js. */
function fakeBox(value = '') {
  return {
    value, min: String(RANGE.min), max: String(RANGE.max), step: String(RANGE.step), dataset: { stepSetting: KEY },
    matches: selector => selector === 'input[data-step-setting]',
  };
}

/** A stepper's minus or plus button in its stepper, holding the box. */
function fakeButton(by, box) {
  const stepper = { querySelector: () => box };
  const button = { dataset: { step: String(by) }, closest: selector => (selector === '.stepper' ? stepper : button) };
  return button;
}

/** Saves into a map, as the settings page's saveSetting does. */
function settings(start) {
  const saved = new Map([[KEY, start]]);
  return { saved, read: key => saved.get(key), save: (key, value) => saved.set(key, value) };
}

test('plus saves a step up and minus a step down', () => {
  const { saved, read, save } = settings(100);
  const plus = fakeButton(UP, fakeBox());
  assert.equal(stepClicked({ target: plus }, read, save), true);
  assert.equal(saved.get(KEY), 110);
  const minus = fakeButton(DOWN, fakeBox());
  stepClicked({ target: minus }, read, save);
  stepClicked({ target: minus }, read, save);
  assert.equal(saved.get(KEY), 90);
});

test('a click elsewhere is not a step', () => {
  const { saved, read, save } = settings(100);
  assert.equal(stepClicked({ target: { closest: () => null } }, read, save), false);
  assert.equal(saved.get(KEY), 100);
});

test('a typed value is saved kept in range, and the box shows what was kept', () => {
  const { saved, read, save } = settings(100);
  const box = fakeBox('450');
  assert.equal(stepTyped({ target: box }, read, save), true);
  assert.equal(saved.get(KEY), 200);
  assert.equal(box.value, '200');
});

test('a change in another field is not the stepper\'s', () => {
  const { saved, read, save } = settings(100);
  assert.equal(stepTyped({ target: { matches: () => false } }, read, save), false);
  assert.equal(saved.get(KEY), 100);
});

test('each box shows its setting', () => {
  const box = fakeBox();
  syncSteppers(/** @type {any} */ ({ querySelectorAll: () => [box] }), key => (key === KEY ? 60 : undefined));
  assert.equal(box.value, '60');
});
