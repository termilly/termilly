// Tests for each font's brightness (js/textbrightness.js, Settings › Appearance › Text): the terminals', the agents'
// and the app's text each move toward the background or away from it, a step at a time, and the App font has no size
// of its own (Zoom is the app's size).
// Run with: node --test tests/js/textbrightness.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { brightnessCss, brighterTerminal, brightnessText, textVariables, applyTextBrightness, BRIGHTNESS } = await import(`${js}/textbrightness.js`);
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

test('Normal is one step dimmer than the theme\'s own colour, Stronger 1 is the theme\'s own; a step mixes 15%', () => {
  assert.equal(brightnessCss('#e6e6e6', 0, 'var(--bg)', '#fff'), 'color-mix(in oklab, #e6e6e6 85%, var(--bg))');
  assert.equal(brightnessCss('#e6e6e6', 1, '#000', '#fff'), '#e6e6e6');
  assert.equal(brightnessCss('#e6e6e6', 3, 'var(--bg)', '#fff'), 'color-mix(in oklab, #e6e6e6 70%, #fff)');
});

test('the steps are named for what they do', () => {
  assert.deepEqual([-2, 0, 3].map(brightnessText), ['Softer 2', 'Normal', 'Stronger 3']);
  assert.deepEqual([BRIGHTNESS.min, BRIGHTNESS.default, BRIGHTNESS.max], [-3, 0, 3]);
});

test('a terminal\'s text and its 16 colours move, its background and cursor stay', () => {
  const theme = { background: '#101010', foreground: '#c0c0c0', cursor: '#ffffff', red: '#c04040', brightWhite: '#f0f0f0', selectionBackground: 'rgba(1,2,3,0.5)' };
  assert.equal(brighterTerminal(theme, 1, false), theme);
  const brighter = brighterTerminal(theme, 2, false);
  assert.deepEqual([brighter.background, brighter.cursor, brighter.selectionBackground], [theme.background, theme.cursor, theme.selectionBackground]);
  assert.equal(brighter.foreground, '#c9c9c9'); // 85% of #c0c0c0 and 15% white
  assert.equal(brighterTerminal(theme, 0, false).foreground, '#a6a6a6'); // Normal: toward the background
  assert.equal(brighterTerminal(theme, 2, true).foreground, '#a3a3a3'); // light: toward black
  assert.equal(brighterTerminal(theme, 2, false), brighter, 'the same theme object, so the terminals aren\'t redrawn for nothing');
});

test('a plugin\'s colours move whichever way they are written, keeping their see-through part', () => {
  const theme = { background: 'rgb(16, 16, 16)', foreground: 'rgb(192, 192, 192)', red: '#c44', blue: 'rgba(64, 64, 192, 0.5)', green: 'teal' };
  const dimmer = brighterTerminal(theme, 0, false);
  assert.equal(dimmer.foreground, '#a6a6a6');
  assert.equal(dimmer.red, '#b03c3c'); // #cc4444 toward #101010
  assert.equal(dimmer.blue, 'rgba(57, 57, 166, 0.5)');
  assert.equal(dimmer.green, 'teal', 'a colour by name stays as it is');
});

/** Clicks the element matching one selector on the Text page. */
const clickOn = selector => TEXT.click({ target: { closest: s => (s === selector ? { dataset: {} } : null) } });
const pickTarget = key => TEXT.click({ target: { closest: s => (s === '[data-font-target]' ? { dataset: { fontTarget: key } } : null) } });

test('size, then brightness, in the card under the sample', () => {
  const html = TEXT.html();
  const at = id => html.indexOf(`id="${id}"`);
  assert.ok(at('font-sample') < at('font-size-value') && at('font-size-value') < at('font-brightness-row') && at('font-brightness-row') < html.indexOf('class="font-picker"'), html);
  assert.ok(html.indexOf('id="font-card"') < at('font-size-value'), 'the size is in the card, not beside the switch');
  assert.ok(html.indexOf('data-bright-range=') > at('font-brightness-row'), 'brightness is a slider');
});

/** Moves the card's brightness slider, set to whatever the switch is on, to a value. */
function slideTo(value) {
  const slider = body.querySelector('input[data-bright-range]');
  slider.value = String(value);
  slider.matches = s => s === 'input[data-bright-range]';
  TEXT.input({ target: slider });
}

test('the slider sets the brightness of the font the switch is on, in tenths, within the steps', () => {
  pickTarget(TERMINAL);
  slideTo(1);
  pickTarget(AGENTS);
  slideTo(-1.3);
  pickTarget(APP);
  slideTo(BRIGHTNESS.max + 2);
  assert.deepEqual([state.settings.terminal.textBrightness, state.settings.agents.textBrightness, state.settings.interface.textBrightness], [1, -1.3, BRIGHTNESS.max]);
});

test('App has no size of its own: its - and + don\'t zoom', () => {
  pickTarget(APP);
  assert.equal(clickOn('#font-larger'), false);
  assert.equal(state.settings.interface.zoom, 100);
});

test('the sample is drawn as bright as the font the switch is on, from the theme\'s own colours', () => {
  assert.deepEqual(textVariables(1, false)[0], ['--text', 'var(--theme-text)']);
  assert.deepEqual(textVariables(0, true)[0], ['--text', 'color-mix(in oklab, var(--theme-text) 85%, var(--surface))']);
  state.settings.agents.textBrightness = 3;
  const sample = body.querySelector('#font-sample');
  const set = /** @type {Record<string, string>} */ ({});
  sample.style = { setProperty: (name, value) => { set[name] = value; } };
  pickTarget(AGENTS);
  assert.equal(set['--text'], 'color-mix(in oklab, var(--theme-text) 70%, #ffffff)');
});

/** A root element that keeps what is set on it, with the theme's colours as base.css gives them. */
function fakeRoot() {
  const props = new Map();
  const dataset = /** @type {Record<string, string>} */ ({});
  globalThis.getComputedStyle = () => ({ getPropertyValue: name => (name.startsWith('--') ? '#808080' : '') });
  return { props, dataset, style: { setProperty: (n, v) => props.set(n, v), removeProperty: n => props.delete(n) } };
}

test('the Chat view keeps its own colours whatever the app\'s level, so changing the app leaves it alone', () => {
  const root = fakeRoot();
  applyTextBrightness(root, { app: -1, agents: -2, light: false });
  const before = root.props.get('--cv-text');
  applyTextBrightness(root, { app: -2, agents: -2, light: false });
  assert.equal(root.props.get('--cv-text'), before);
  assert.equal(root.dataset.chatText, '');
  applyTextBrightness(root, { app: 1, agents: 1, light: false });
  assert.equal(root.dataset.chatText, undefined, 'all at the theme\'s own colours: nothing of its own');
});

test('the Terminal sample is drawn in the terminal\'s own colours at its level', async () => {
  const { terminalSampleColours } = await import(`${js}/terminals.js`);
  const colours = Object.fromEntries(terminalSampleColours(0));
  assert.ok(colours['--text'] && colours['--muted'], JSON.stringify(colours));
  assert.notEqual(Object.fromEntries(terminalSampleColours(3))['--text'], colours['--text']);
});
