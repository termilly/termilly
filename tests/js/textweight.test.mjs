// Tests for each font's text weight (js/textweight.js, Settings › Appearance › Text): the terminals', the agents' and
// the app's text each get lighter or bolder, regular and bold text together.
// Run with: node --test tests/js/textweight.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { weightText, textWeight, terminalWeights, applyTextWeight, WEIGHT } = await import(`${js}/textweight.js`);
const { default: TEXT } = await import(`${js}/settings/appearancetext.js`);
const { LAYOUT_TAB } = await import(`${js}/themepickerlayout.js`);
const { state } = await import(`${js}/store.js`);
const { body } = await import(`${js}/settings/page.js`);

const SLIDER = 'input[data-weight-range]';

beforeEach(() => {
  state.settings.terminal = { fontFamily: 'Consolas', fontSize: 13, textBrightness: 0, textWeight: 0 };
  state.settings.agents = { font: null, fontSize: null, textBrightness: 0, textWeight: 0 };
  state.settings.interface = { ...state.settings.interface, font: 'Geist', zoom: 100, textBrightness: 0, textWeight: 0 };
});

/** What applyTextWeight sets on the root. */
function weightsAt(levels) {
  const set = /** @type {Record<string, string>} */ ({});
  applyTextWeight({ style: { setProperty: (name, value) => { set[name] = value; } } }, levels);
  return set;
}

test('the levels are named for what they do', () => {
  assert.deepEqual([-2, 0, 3].map(weightText), ['Lighter 2', 'Normal', 'Bolder 3']);
  assert.deepEqual([WEIGHT.min, WEIGHT.default, WEIGHT.max], [-2, 0, 3]);
});

test('Normal is what the stylesheet has', async () => {
  const css = await readFile(new URL(`${js}/../css/base.css`, import.meta.url), 'utf8');
  for (const [name, weight] of Object.entries(weightsAt({ app: 0, agents: 0 }))) assert.ok(css.includes(`  ${name}: ${weight};`), name);
});

test('the app\'s and the agents\' weights move apart, regular and bold together', () => {
  assert.deepEqual(weightsAt({ app: 1, agents: -1 }), {
    '--weight-text': '500', '--weight-medium': '600', '--weight-strong': '700', '--cv-weight-text': '300', '--cv-weight-strong': '500',
  });
});

test('a terminal\'s bold stays bolder than its text, up to the heaviest there is', () => {
  assert.deepEqual(terminalWeights(0, true), { fontWeight: 400, fontWeightBold: 700 });
  assert.deepEqual(terminalWeights(WEIGHT.max, true), { fontWeight: 700, fontWeightBold: 900 });
  assert.deepEqual(terminalWeights(1, false), { fontWeight: 500, fontWeightBold: 500 }, 'no bold face: none is faked');
});

test('Weight is in the font card, between the size and the brightness', () => {
  const html = TEXT.html();
  const at = id => html.indexOf(`id="${id}"`);
  assert.ok(at('font-size-value') < at('font-weight-row') && at('font-weight-row') < at('font-brightness-row'));
});

test('the slider sets the weight of the font the switch is on, and the sample shows it', () => {
  for (const [font, value] of [['terminal.fontFamily', 1], ['agents.font', -1], ['interface.font', WEIGHT.max + 4]]) {
    TEXT.click({ target: { closest: s => (s === '[data-font-target]' ? { dataset: { fontTarget: font } } : null) } });
    const slider = body.querySelector(SLIDER);
    slider.value = String(value);
    slider.matches = s => s === SLIDER;
    TEXT.input({ target: slider });
  }
  const { terminal, agents, interface: app } = state.settings;
  assert.deepEqual([terminal.textWeight, agents.textWeight, app.textWeight], [1, -1, WEIGHT.max]);
  TEXT.sync(body);
  assert.equal(body.querySelector('#font-sample').style.fontWeight, String(textWeight(WEIGHT.max)));
});

test('the Appearance picker has the three weights too', () => {
  for (const group of ['interface', 'terminal', 'agents']) assert.ok(LAYOUT_TAB.html.includes(`data-weight-range="${group}.textWeight"`), group);
});
