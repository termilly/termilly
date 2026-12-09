// Tests for the agents' font (js/agentfont.js, js/textsize.js, Settings › Appearance › Text): the Termilly view follows the
// terminals' font and size until it has its own, and Full and the terminals never take the agents'.
// Run with: node --test tests/js/agentfont.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { agentFont, agentFontSize, setAgentFontSize } = await import(`${js}/agentfont.js`);
const { stepTextSize, resetTextSize } = await import(`${js}/textsize.js`);
const { default: TEXT } = await import(`${js}/settings/appearancetext.js`);
const { layer } = await import(`${js}/settings/page.js`);
const { state } = await import(`${js}/store.js`);
const { AGENT_KIND, AGENT_SOURCE, AGENT_STATE } = await import(`${js}/constants.js`);
const { DEFAULT_FONT_SIZE, MIN_FONT_SIZE, MAX_FONT_SIZE } = await import(`${js}/preferences.js`);

const AGENT_FONT = 'agents.font';
const sizes = () => [state.settings.terminal.fontSize, state.settings.agents.fontSize];

/** Where keys are pressed in a terminal whose agent shows in this view. */
function keysIn(id, compactView, inScreen = false) {
  state.tabs.set(id, { id, tags: [], compactView, agent: { kind: AGENT_KIND.claude, source: AGENT_SOURCE.hooks, state: AGENT_STATE.working } });
  return { ownerDocument: globalThis.document, closest: s => (s === '.xterm' && !inScreen ? null : { dataset: { tab: id } }) };
}

/** Picks a font in the Settings list, '' for the one that follows. */
const pickFont = (key, font) => TEXT.click({ target: { closest: s => (s === '.font-option'
  ? { dataset: { font }, closest: () => ({ dataset: { fontSetting: key } }) } : null) } });

beforeEach(() => {
  layer.hidden = true;
  state.tabs.clear();
  state.settings.terminal = { fontFamily: 'Consolas', fontSize: 15 };
  state.settings.agents = { font: null, fontSize: null };
});

test('the view is in the terminals\' font and size until it has its own', () => {
  assert.deepEqual([agentFont(), agentFontSize()], ['Consolas', 15]);
  state.settings.agents = {}; // saved before the setting
  assert.deepEqual([agentFont(), agentFontSize()], ['Consolas', 15]);
  state.settings.agents = { font: 'Geist', fontSize: 18 };
  assert.deepEqual([agentFont(), agentFontSize()], ['Geist', 18]);
});

test('its size stays in the range the host keeps', () => {
  setAgentFontSize(MAX_FONT_SIZE + 1);
  assert.equal(agentFontSize(), MAX_FONT_SIZE);
  setAgentFontSize(MIN_FONT_SIZE - 1);
  assert.equal(agentFontSize(), MIN_FONT_SIZE);
});

test('without a size of its own, the keys change the terminals\' size from the view too', () => {
  stepTextSize(1, keysIn('a', true));
  assert.deepEqual(sizes(), [16, null]);
  resetTextSize(keysIn('a', true));
  assert.deepEqual(sizes(), [DEFAULT_FONT_SIZE, null]);
});

test('with its own, the keys change it in Minimal, Compact and Detailed, and the terminals\' in Full', () => {
  state.settings.agents.fontSize = 18;
  for (const view of ['minimal', true, 'detailed']) stepTextSize(1, keysIn('a', view));
  assert.deepEqual(sizes(), [15, 21]);
  stepTextSize(-1, keysIn('b', undefined));
  assert.deepEqual(sizes(), [14, 21]);
  resetTextSize(keysIn('a', 'detailed'));
  assert.deepEqual(sizes(), [14, null]);
});

test('the keys in the terminal\'s screen, in the view\'s drawer, are for the terminals', () => {
  state.settings.agents.fontSize = 18;
  stepTextSize(1, keysIn('a', 'detailed', true));
  assert.deepEqual(sizes(), [16, 18]);
});

test('the keys on the Settings page are for the terminals, whatever is behind it', () => {
  state.settings.agents.fontSize = 18;
  layer.hidden = false;
  stepTextSize(1, keysIn('a', 'detailed'));
  assert.deepEqual(sizes(), [16, 18]);
});

test('Settings picks between Terminal, Agents and App', () => {
  assert.deepEqual([...TEXT.html().matchAll(/data-font-target="([^"]+)"/g)].map(m => m[1]), ['terminal.fontFamily', AGENT_FONT, 'interface.font']);
});

test('a font picked for agents leaves the terminals\', and Same as terminal takes their font and size', () => {
  pickFont(AGENT_FONT, 'Geist');
  state.settings.agents.fontSize = 18;
  assert.deepEqual([agentFont(), state.settings.terminal.fontFamily], ['Geist', 'Consolas']);
  pickFont(AGENT_FONT, '');
  assert.deepEqual([agentFont(), agentFontSize()], ['Consolas', 15]);
});

/** Clicks the element matching one selector on the Text page. */
const clickOn = selector => TEXT.click({ target: { closest: s => (s === selector ? { dataset: {} } : null) } });
const listShut = () => /class="font-picker"[^>]*\shidden/.test(TEXT.html());

test('the picked font shows as a sample, and the list is shut on each new draw, even when Change opened it', () => {
  const html = TEXT.html();
  assert.match(html, /id="font-sample"/);
  assert.doesNotMatch(html, /font-size-range|font-target-note/); // no slider, no line naming every font
  assert.equal(listShut(), true);
  assert.equal(clickOn('#font-change'), true);
  assert.equal(listShut(), true);
});

test('- and + change the size of the font the switch is on', () => {
  state.settings.agents.fontSize = 14;
  TEXT.click({ target: { closest: s => (s === '[data-font-target]' ? { dataset: { fontTarget: AGENT_FONT } } : null) } });
  clickOn('#font-larger');
  assert.deepEqual(sizes(), [15, 15]);
  clickOn('#font-smaller');
  clickOn('#font-smaller');
  assert.deepEqual(sizes(), [15, 13]);
});
