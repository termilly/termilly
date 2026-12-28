// @ts-check
// Tests for moving the main window by its bars (js/windowgrip.js): the title bar and the Workspaces bar.
// Run with: node --test tests/js/windowgrip.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot/';
const { document } = globalThis;
await import(`${root}js/windowgrip.js`);

const bars = Object.entries({
  'title bar': /** @type {any} */ (document.getElementById('titlebar')),
  'Workspaces bar': /** @type {any} */ (document.querySelector('#sidebar .side-open > .side-head')),
});
/** A press on the bar itself, or on something in it that `inside` names. @param {{ button?: number, detail?: number, inside?: string }} how */
const press = ({ button = 0, detail = 1, inside }) => ({
  button, detail, target: { closest: (/** @type {string} */ selector) => (inside && selector.split(', ').includes(inside) ? {} : null) },
});
const actions = () => sentToHost.filter(m => m.type === 'window').map(m => m.action);

beforeEach(() => { sentToHost.length = 0; });

for (const [name, bar] of bars) {
  test(`${name}: the left button on an empty spot moves the window, a double-click maximizes it`, () => {
    bar.dispatch('mousedown', press({}));
    bar.dispatch('mousedown', press({ detail: 2 }));
    assert.deepEqual(actions(), ['drag', 'maximize']);
  });

  test(`${name}: its buttons and the other mouse buttons don't move the window`, () => {
    for (const how of [{ inside: 'button' }, { inside: '[role="button"]' }, { inside: '.searchbox' }, { button: 1 }, { button: 2 }]) bar.dispatch('mousedown', press(how));
    assert.deepEqual(actions(), []);
  });
}
