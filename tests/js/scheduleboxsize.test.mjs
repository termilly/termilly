// Tests for scheduleboxsize.js: the Schedules window's command or prompt box keeps the height it was dragged to, and a
// box made taller makes the window as tall as the whole form needs (the host keeps it on the screen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growthFor, fitBox } from '../../src/Termilly.Desktop/wwwroot/js/scheduleboxsize.js';

/** A document that holds its listeners, so a test can let go of the mouse. */
function fakeDocument() {
  /** @type {Map<string, Function[]>} */
  const listeners = new Map();
  return {
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    fire(type) {
      const now = listeners.get(type) ?? [];
      listeners.delete(type); // they're added once
      for (const fn of now) fn();
    },
  };
}

/**
 * A form that scrolls: `room` tall, holding `rest` of other fields and a box `own` tall on its own.
 * @param {{ room: number, rest: number, own: number, name?: string }} sizes
 */
function fakeForm({ room, rest, own, name = 'command' }) {
  const doc = fakeDocument();
  /** @type {Map<string, Function>} */
  const boxListeners = new Map();
  const box = {
    name, style: { height: '' }, isConnected: true, ownerDocument: doc,
    get offsetHeight() { return this.style.height ? parseFloat(this.style.height) : own; },
    addEventListener(type, fn) { boxListeners.set(type, fn); },
    /** The user drags the grip to a height and lets go. @param {number} height */
    drag(height) {
      boxListeners.get('mousedown')?.();
      this.style.height = `${height}px`;
      doc.fire('mouseup');
    },
    /** A click in the box: its grip not moved. */
    click() {
      boxListeners.get('mousedown')?.();
      doc.fire('mouseup');
    },
  };
  const form = {
    clientHeight: room,
    get scrollHeight() { return Math.max(room, rest + box.offsetHeight); },
    querySelector: () => box,
  };
  return { form, box };
}

/** What the window was asked, and the heights kept. @param {Record<string, number>} [kept] */
function needsOf(kept = {}) {
  /** @type {number[]} */
  const grown = [];
  const heights = { ...kept };
  return {
    grown, heights,
    needs: { heights: () => heights, saveHeight: (name, h) => { heights[name] = h; }, grow: by => grown.push(by) },
  };
}

test('a box made taller grows the window by all the form overflows by, though it scrolled before', () => {
  assert.equal(growthFor({ overflow: 80, boxHeight: 300, ownHeight: 100 }), 80);
  assert.equal(growthFor({ overflow: 500, boxHeight: 300, ownHeight: 100 }), 500);
});

test('a form that fits, or a box no taller than its own, grows nothing', () => {
  assert.equal(growthFor({ overflow: 0, boxHeight: 300, ownHeight: 100 }), 0);
  assert.equal(growthFor({ overflow: 120, boxHeight: 100, ownHeight: 100 }), 0);
  assert.equal(growthFor({ overflow: 120, boxHeight: 80, ownHeight: 100 }), 0);
});

test('a box drawn takes the height kept for it, and the window keeps the size it was left at', () => {
  const { form, box } = fakeForm({ room: 500, rest: 400, own: 80 });
  const { needs, grown } = needsOf({ command: 260 });
  fitBox(/** @type {any} */ (form), needs);
  assert.equal(box.style.height, '260px');
  assert.deepEqual(grown, []); // the form scrolls instead
});

test('with no height kept, the box stays as it is and the window too', () => {
  const { form, box } = fakeForm({ room: 500, rest: 400, own: 80 });
  const { needs, grown } = needsOf();
  fitBox(/** @type {any} */ (form), needs);
  assert.equal(box.style.height, '');
  assert.deepEqual(grown, []);
});

test('dragging the box taller keeps its height and grows the window for it', () => {
  const { form, box } = fakeForm({ room: 500, rest: 400, own: 80, name: 'prompt' });
  const { needs, grown, heights } = needsOf();
  fitBox(/** @type {any} */ (form), needs);
  box.drag(200);
  assert.deepEqual(heights, { prompt: 200 });
  assert.deepEqual(grown, [100]);
});

test('dragging it within the room there is keeps its height, the window as it is', () => {
  const { form, box } = fakeForm({ room: 600, rest: 400, own: 80 });
  const { needs, grown, heights } = needsOf();
  fitBox(/** @type {any} */ (form), needs);
  box.drag(150);
  assert.deepEqual(heights, { command: 150 });
  assert.deepEqual(grown, []);
});

test('a form that already scrolled grows by all it overflows by when the box is dragged taller', () => {
  // 200 over before the drag (500 + 80 in 380), and 100 more from it.
  const { form, box } = fakeForm({ room: 380, rest: 500, own: 80 });
  const { needs, grown } = needsOf();
  fitBox(/** @type {any} */ (form), needs);
  assert.deepEqual(grown, []); // the box as it is: the window too
  box.drag(180);
  assert.deepEqual(grown, [300]);
});

test('a tall box kept, drawn in a short window, leaves the window as the user sized it', () => {
  const { form } = fakeForm({ room: 300, rest: 400, own: 80 });
  const { needs, grown } = needsOf({ command: 260 });
  fitBox(/** @type {any} */ (form), needs);
  fitBox(/** @type {any} */ (form), needs);
  assert.deepEqual(grown, []);
});

test('fitted again (moved into its own window), the box is not wired twice', () => {
  const { form, box } = fakeForm({ room: 600, rest: 400, own: 80 });
  const { needs, grown, heights } = needsOf();
  fitBox(/** @type {any} */ (form), needs);
  fitBox(/** @type {any} */ (form), needs);
  box.drag(300);
  assert.deepEqual(heights, { command: 300 });
  assert.deepEqual(grown, [100]);
});

test('a click on the box that changes nothing keeps nothing', () => {
  const { form, box } = fakeForm({ room: 500, rest: 400, own: 80 });
  const { needs, grown, heights } = needsOf();
  fitBox(/** @type {any} */ (form), needs);
  box.click();
  assert.deepEqual(grown, []);
  assert.deepEqual(heights, {});
});
