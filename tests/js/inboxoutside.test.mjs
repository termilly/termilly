// Tests for the notification center going away on a click outside it, with its own switch to open itself on
// (src/Termilly.Desktop/wwwroot/js/inboxoutside.js, inboxpanel.js).
// Run with: node --test tests/js/inboxoutside.test.mjs
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

const onPage = /** @type {Record<string, Function[]>} */ ({});
/** @type {any} */ (globalThis.document).addEventListener = (/** @type {string} */ type, /** @type {Function} */ fn) => { (onPage[type] ??= []).push(fn); };
let reducedMotion = false;
globalThis.matchMedia = /** @type {any} */ (() => ({ matches: reducedMotion, addEventListener() {} }));

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { inboxShown, toggleInbox } = await import(`${js}/inboxpanel.js`);
const { OPEN_SETTING } = await import(`${js}/inboxautoopen.js`);
const { setSetting } = await import(`${js}/preferences.js`);
const { emit, EVENTS } = await import(`${js}/store.js`);
const { setFront, takeAway } = await import(`${js}/panes.js`);
const { PANEL_LEAVING } = await import(`${js}/layoutmotion.js`);

/** @type {any} */
const panel = made.find(e => e.origin === 'inboxpanel.js' && e.id === 'inbox');
const inPanel = { closest: () => null, dataset: {} };
const elsewhere = { closest: () => null };
/** Something over the page: a dialog, a menu. */
const floating = { closest: (/** @type {string} */ sel) => (sel.includes('.modal-layer') ? {} : null) };
panel.contains = (/** @type {any} */ el) => el === inPanel;

/** The slides the panel was given, each with its events. @type {any[]} */
let slides = [];
panel.animate = (/** @type {any[]} */ frames) => {
  const events = /** @type {Record<string, Function>} */ ({});
  const slide = { frames, addEventListener: (/** @type {string} */ type, /** @type {Function} */ fn) => { events[type] = fn; }, cancel() {}, finish: () => events.finish() };
  slides.push(slide);
  return slide;
};

const fire = (/** @type {string} */ type, /** @type {any} */ e) => { for (const fn of onPage[type] ?? []) fn(e); };
const press = (/** @type {any} */ target, button = 0) => fire('pointerdown', { target, button });
const release = (/** @type {any} */ target, button = 0) => fire('pointerup', { target, button });
const click = (/** @type {any} */ target, button = 0) => {
  press(target, button);
  release(target, button);
  mock.timers.tick(1);
};

beforeEach(() => {
  reducedMotion = false;
  for (const s of slides) s.finish();
  slides = [];
  setSetting(OPEN_SETTING, true);
  if (!inboxShown()) toggleInbox();
});

test('on: a click outside slides it out', () => {
  click(elsewhere);
  assert.equal(inboxShown(), false);
  assert.equal(slides.length, 1);
  assert.match(slides[0].frames.at(-1).transform, /translateX\(100%\)/);
  assert.equal(panel.classList.contains(PANEL_LEAVING), true, 'still drawn while it slides');
  slides[0].finish();
  assert.equal(panel.classList.contains(PANEL_LEAVING), false);
});

test('off: it stays, as before', () => {
  setSetting(OPEN_SETTING, false);
  click(elsewhere);
  assert.equal(inboxShown(), true);
});

test('a click in it, in a dialog or menu over the page, or with another button leaves it open', () => {
  click(inPanel);
  click(floating);
  click(elsewhere, 2);
  assert.equal(inboxShown(), true);
});

test('text selected from inside it out over the terminals leaves it open', () => {
  press(inPanel);
  release(elsewhere);
  mock.timers.tick(1);
  assert.equal(inboxShown(), true);
});

test('it goes once the button is let go, so what is clicked does not move away under the mouse', () => {
  press(elsewhere);
  mock.timers.tick(1);
  assert.equal(inboxShown(), true);
});

test('a click that itself opens or closes it has its way', () => {
  press(elsewhere);
  release(elsewhere);
  emit(EVENTS.openInbox, {});
  mock.timers.tick(1);
  assert.equal(inboxShown(), true, 'asked for by the click');
  press(elsewhere);
  release(elsewhere);
  toggleInbox();
  mock.timers.tick(1);
  assert.equal(inboxShown(), false, 'its button closed it');
});

test('one that opened itself in the middle of a click stays', () => {
  toggleInbox();
  press(elsewhere);
  emit(EVENTS.openInbox, {});
  release(elsewhere);
  mock.timers.tick(1);
  assert.equal(inboxShown(), true);
});

test('closed and opened with its keys in the middle of a click, it stays', () => {
  press(elsewhere);
  toggleInbox();
  toggleInbox();
  release(elsewhere);
  mock.timers.tick(1);
  assert.equal(inboxShown(), true);
});

test('the keys go back to the terminals when they were in it, but not from another window the click went to', () => {
  let given = 0;
  const front = { focus: () => { given++; }, leave() {} };
  setFront(front);
  const page = /** @type {any} */ (globalThis.document);
  page.activeElement = inPanel;
  page.hasFocus = () => false;
  given = 0;
  click(elsewhere);
  assert.equal(given, 0, 'in another window');
  toggleInbox();
  page.hasFocus = () => true;
  given = 0;
  click(elsewhere);
  assert.equal(given, 1);
  page.activeElement = null;
  takeAway(front);
});

test('opened again while it slides out, it is back in its place', () => {
  click(elsewhere);
  toggleInbox();
  assert.equal(inboxShown(), true);
  assert.equal(panel.classList.contains(PANEL_LEAVING), false);
});

test('with less motion it goes at once', () => {
  reducedMotion = true;
  click(elsewhere);
  assert.equal(inboxShown(), false);
  assert.equal(slides.length, 0);
});

test('closed with its own button it goes at once, as before', () => {
  toggleInbox();
  assert.equal(slides.length, 0);
});
