// Tests for agentcolors.js, with the bundled xterm.js: GitHub Copilot's own background is left out, so it sits on the theme's;
// other programs get the colours they ask for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const { wireAgentColors } = await import('../../src/Termilly.Desktop/wwwroot/js/agentcolors.js');
const { emit, EVENTS, state, installedAgents } = await import('../../src/Termilly.Desktop/wwwroot/js/store.js');

const module = { exports: {} };
new Function('module', 'exports', readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/lib/xterm.js', import.meta.url), 'utf8'))(module, module.exports);

/** What Copilot sends as it starts: its text colour and its navy background. */
const NAVY = '\x1b]10;#F0F6FC\x07\x1b]11;#0D1117\x07';

/** A terminal, and the colour requests that reached xterm: sets, questions and resets. */
function terminal(tab) {
  const term = new module.exports.Terminal({ cols: 80, rows: 24 });
  const reached = [];
  // Asked after the handler under test (xterm asks the newest first).
  for (const id of [10, 11, 110, 111]) term.parser.registerOscHandler(id, data => { reached.push(data ? `${id};${data}` : String(id)); return true; });
  wireAgentColors(tab, term);
  tab.view = { term };
  // At once, with what's still to be written: the stub's timers stand still, and write() waits on one.
  return { reached, write: (/** @type {string} */ text) => term._core.writeSync(text) };
}

test('Copilot\'s colours are left out, however the terminal knows it runs', () => {
  for (const tab of [{ running: { command: 'copilot --resume' } }, { interactive: 'copilot.exe' }]) {
    const t = terminal(tab);
    t.write(NAVY);
    assert.deepEqual(t.reached, []);
  }
});

test('its questions about the colours are answered', () => {
  const t = terminal({ running: { command: 'copilot' } });
  t.write('\x1b]11;?\x07');
  assert.deepEqual(t.reached, ['11;?']);
});

test('other programs and agents get the colours they ask for', () => {
  for (const tab of [{}, { running: { command: 'vim' } }, { running: { command: 'claude' } }, { running: { command: 'opencode mini' } }]) {
    const t = terminal(tab);
    t.write(NAVY);
    assert.deepEqual(t.reached, ['10;#F0F6FC', '11;#0D1117']);
    emit(EVENTS.tab, tab);
    t.write('');
    assert.equal(t.reached.length, 2, 'nothing is given back');
  }
});

test('set before Copilot was seen there, the theme\'s colours come back, once', () => {
  const tab = {};
  const t = terminal(tab);
  t.write(NAVY);
  tab.interactive = 'copilot.exe';
  emit(EVENTS.tab, tab);
  emit(EVENTS.tab, tab);
  t.write('');
  assert.deepEqual(t.reached.slice(2), ['110', '111']);
});

test('a background set by the shell stays when Copilot starts there', () => {
  const tab = {};
  const t = terminal(tab);
  t.write('\x1b]11;#123456\x07');
  tab.running = { command: 'copilot' };
  t.write(NAVY);
  tab.interactive = 'copilot.exe';
  emit(EVENTS.tab, tab);
  t.write('');
  assert.deepEqual(t.reached, ['11;#123456']);
});

test('an agent whose menu item starts it with more than its program counts as installed', () => {
  state.profiles = [{ startCommand: 'opencode mini' }, { startCommand: 'claude' }, { startCommand: null }];
  assert.deepEqual(installedAgents(), ['claude', 'opencode']);
});
