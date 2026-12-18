// Tests for how going to another workspace moves (src/Termilly.Desktop/wwwroot/js/workspaceswitch.js): the setting on
// the root element, which css/panes.css reads, and off. Run with: node --test tests/js/workspaceswitch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const root = '../../src/Termilly.Desktop/wwwroot';
const { state, emit, EVENTS } = await import(`${root}/js/store.js`);
const { SETTING_VALUES } = await import(`${root}/js/constants.js`);
const { animatesSwitch } = await import(`${root}/js/workspaceswitch.js`);
const css = readFileSync(new URL(`${root}/css/panes.css`, import.meta.url), 'utf8');
const { workspaceTransition } = SETTING_VALUES;

/** What the root element says with these settings. @param {object} settings */
function shown(settings) {
  Object.assign(state.settings.interface, { workspaceAnimation: undefined, workspaceTransition: undefined }, settings);
  emit(EVENTS.settings);
  return globalThis.document.documentElement.dataset.workspaceSwitch;
}

test('each way of switching is on the root element, and Slide when none is saved', () => {
  for (const way of workspaceTransition.all) assert.equal(shown({ workspaceAnimation: true, workspaceTransition: way }), way);
  assert.equal(shown({}), workspaceTransition.slide);
  assert.equal(animatesSwitch(), true);
});

test('turned off, no way shows, whichever is picked', () => {
  assert.equal(shown({ workspaceAnimation: false, workspaceTransition: workspaceTransition.zoom }), 'off');
  assert.equal(animatesSwitch(), false);
});

test('the stylesheet has a rule for off and for every way but the default', () => {
  for (const way of ['off', ...workspaceTransition.all.filter(w => w !== workspaceTransition.default)]) {
    assert.ok(css.includes(`[data-workspace-switch="${way}"]`), way);
  }
});
