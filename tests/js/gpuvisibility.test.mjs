import test from 'node:test';
import assert from 'node:assert/strict';
import { observeVisibility } from '../../src/Termilly.Desktop/wwwroot/js/gpuvisibility.js';

test('WebGL follows both pane and window visibility until detached', () => {
  const doc = new EventTarget();
  let report;
  let disconnected = false;
  doc.defaultView = { IntersectionObserver: class {
    constructor(callback) { report = callback; }
    observe() {}
    disconnect() { disconnected = true; }
  } };
  const changes = [];
  const stop = observeVisibility({ ownerDocument: doc }, value => changes.push(value));
  function hide(hidden) {
    doc.hidden = hidden;
    doc.dispatchEvent(new Event('visibilitychange'));
  }
  hide(true);
  report([{ isIntersecting: true }]);
  assert.deepEqual(changes, []);
  hide(false);
  hide(true);
  hide(false);
  report([{ isIntersecting: true }, { isIntersecting: false }]);
  hide(true);
  hide(false);
  stop();
  report([{ isIntersecting: true }]);
  assert.equal(disconnected, true);
  assert.deepEqual(changes, [true, false, true, false]);
});
