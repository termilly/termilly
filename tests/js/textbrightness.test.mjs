// Tests for each font's brightness (js/textbrightness.js, Settings › Appearance › Text): the terminals', the agents'
// and the app's text each move toward the background or away from it, a step at a time, and the App font has no size
// of its own (Zoom is the app's size).
// Run with: node --test tests/js/textbrightness.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { brightnessCss, brighterTerminal, brightnessText, textVariables, BRIGHTNESS } = await import(`${js}/textbrightness.js`);
const { default: TEXT } = await import(`${js}/settings/appearancetext.js`);
const { state } = await import(`${js}/store.js`);
const { body } = await import(`${js}/settings/page.js`);

const TERMINAL = 'terminal.fontFamily';
const AGENTS = 'agents.font';
const APP = 'interface.font';

beforeEach(() => {
  state.settings.terminal = { fontFamily: 'Consolas', fontSize: 13, textBrightness: 0 };
  state.settings.agents = { font: null, fontSize: null, textBrightness: 0 };
  state.settings.interface = { ...state.settings.interface, font: 'Geist', zoom: 100, textBrightness: 0 };
});

test('the theme\'s own colour at Normal; a step mixes 15% toward the background or toward full', () => {
  assert.equal(brightnessCss('#e6e6e6', 0, '#000', '#fff'), '#e6e6e6');
  assert.equal(brightnessCss('#e6e6e6', -1, 'var(--bg)', '#fff'), 'color-mix(in oklab, #e6e6e6 85%, var(--bg))');
  assert.equal(brightnessCss('#e6e6e6', 2, 'var(--bg)', '#fff'), 'color-mix(in oklab, #e6e6e6 70%, #fff)');
});

test('the steps are named for what they do', () => {
  assert.deepEqual([-2, 0, 3].map(brightnessText), ['Dimmer 2', 'Normal', 'Brighter 3']);
  assert.deepEqual([BRIGHTNESS.min, BRIGHTNESS.default, BRIGHTNESS.max], [-3, 0, 3]);
});

test('a terminal\'s text and its 16 colours move, its background and cursor stay', () => {
  const theme = { background: '#101010', foreground: '#c0c0c0', cursor: '#ffffff', red: '#c04040', brightWhite: '#f0f0f0', selectionBackground: 'rgba(1,2,3,0.5)' };
  assert.equal(brighterTerminal(theme, 0, false), theme);
  const brighter = brighterTerminal(theme, 1, false);
  assert.deepEqual([brighter.background, brighter.cursor, brighter.selectionBackground], [theme.background, theme.cursor, theme.selectionBackground]);
  assert.equal(brighter.foreground, '#c9c9c9'); // 85% of #c0c0c0 and 15% white
  assert.equal(brighterTerminal(theme, -1, false).foreground, '#a6a6a6'); // toward the background
  assert.equal(brighterTerminal(theme, 1, true).foreground, '#a3a3a3'); // light: toward black
  assert.equal(brighterTerminal(theme, 1, false), brighter, 'the same theme object, so the terminals aren\'t redrawn for nothing');
});

test('a colour that isn\'t #rrggbb is left as it is', () => {
  const theme = { background: '#101010', foreground: 'rgb(200, 200, 200)', red: '#c04040' };
  const brighter = brighterTerminal(theme, 2, false);
  assert.equal(brighter.foreground, theme.foreground);
  assert.notEqual(brighter.red, theme.red);
});

/** Clicks the element matching one selector on the Text page. */
const clickOn = selector => TEXT.click({ target: { closest: s => (s === selector ? { dataset: {} } : null) } });
const pickTarget = key => TEXT.click({ target: { closest: s => (s === '[data-font-target]' ? { dataset: { fontTarget: key } } : null) } });

test('size, then brightness, in the card under the sample', () => {
  const html = TEXT.html();
  const at = id => html.indexOf(`id="${id}"`);
  assert.ok(at('font-sample') < at('font-size-value') && at('font-size-value') < at('font-brightness-value') && at('font-brightness-value') < html.indexOf('class="font-picker"'), html);
  assert.ok(html.indexOf('id="font-card"') < at('font-size-value'), 'the size is in the card, not beside the switch');
});

test('- and + set the brightness of the font the switch is on, within the steps', () => {
  pickTarget(TERMINAL);
  clickOn('#font-brighter');
  pickTarget(AGENTS);
  clickOn('#font-dimmer');
  pickTarget(APP);
  for (let i = 0; i < 5; i++) clickOn('#font-brighter');
  assert.deepEqual([state.settings.terminal.textBrightness, state.settings.agents.textBrightness, state.settings.interface.textBrightness], [1, -1, BRIGHTNESS.max]);
});

test('App has no size of its own: its - and + don\'t zoom', () => {
  pickTarget(APP);
  assert.equal(clickOn('#font-larger'), false);
  assert.equal(state.settings.interface.zoom, 100);
});

test('the sample is drawn as bright as the font the switch is on, from the theme\'s own colours', () => {
  assert.deepEqual(textVariables(0, false)[0], ['--text', 'var(--theme-text)']);
  assert.deepEqual(textVariables(-1, true)[0], ['--text', 'color-mix(in oklab, var(--theme-text) 85%, var(--surface))']);
  state.settings.agents.textBrightness = 2;
  const sample = body.querySelector('#font-sample');
  const set = /** @type {Record<string, string>} */ ({});
  sample.style = { setProperty: (name, value) => { set[name] = value; } };
  pickTarget(AGENTS);
  assert.equal(set['--text'], 'color-mix(in oklab, var(--theme-text) 70%, #ffffff)');
});
