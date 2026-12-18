// Tests for whether going to another workspace is animated (src/Termilly.Desktop/wwwroot/js/workspaceswitch.js): off is
// on the root element, which css/panes.css reads. Run with: node --test tests/js/workspaceswitch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot';
const { state, emit, EVENTS } = await import(`${root}/js/store.js`);
const { animatesSwitch } = await import(`${root}/js/workspaceswitch.js`);
const css = readFileSync(new URL(`${root}/css/panes.css`, import.meta.url), 'utf8');

/** What the root element says with the setting at a value. @param {boolean} [on] */
function shown(on) {
  state.settings.interface.workspaceAnimation = on;
  emit(EVENTS.settings);
  return globalThis.document.documentElement.dataset.workspaceSwitch;
}

test('animated unless it was turned off', () => {
  assert.equal(shown(undefined), undefined);
  assert.equal(animatesSwitch(), true);
  assert.equal(shown(false), 'off');
  assert.equal(animatesSwitch(), false);
  assert.equal(shown(true), undefined);
});

test('off has its rule in the stylesheet', () => {
  assert.match(css, /\[data-workspace-switch="off"\] \.ws-layer \{ animation: none; \}/);
});
