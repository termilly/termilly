// Tests for agentfills.js, with the bundled xterm.js: the bar GitHub Copilot paints behind its input line (its GitHub theme's
// navy, or grey on a light background) is left out, so it's as the rest of the terminal; every other colour stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './domstub.mjs';

const { wireAgentColors } = await import('../../src/Termilly.Desktop/wwwroot/js/agentcolors.js');

const module = { exports: {} };
new Function('module', 'exports', readFileSync(new URL('../../src/Termilly.Desktop/wwwroot/lib/xterm.js', import.meta.url), 'utf8'))(module, module.exports);

const NAVY = '2;20;27;34';
const LIGHT_GREY = '2;232;233;235';
const COPILOT = { running: { command: 'copilot' } };

/** A terminal, and what its first line's cells look like. @param {object} tab */
function terminal(tab) {
  const term = new module.exports.Terminal({ cols: 40, rows: 4, allowProposedApi: true });
  wireAgentColors(tab, term);
  return {
    write: (/** @type {string} */ text) => term._core.writeSync(text),
    cell: (/** @type {number} */ x) => {
      const cell = term.buffer.active.getLine(0).getCell(x);
      return {
        text: cell.getChars(), back: cell.isBgDefault() ? null : cell.getBgColor(), fore: cell.isFgDefault() ? null : cell.getFgColor(),
        hidden: !!cell.isInvisible(), bold: !!cell.isBold(),
      };
    },
  };
}
const PLAIN = { back: null, fore: null, hidden: false, bold: false };

test('the input line has the terminal’s background, and its text keeps its own look', () => {
  for (const fill of [`48;${NAVY}`, `48;${LIGHT_GREY}`, '48:2::20:27:34', '48;2;20:27:34']) {
    const t = terminal(COPILOT);
    t.write(`\x1b[1;${fill};38;2;255;0;0mhi`);
    assert.deepEqual(t.cell(0), { text: 'h', back: null, fore: 0xff0000, hidden: false, bold: true }, fill);
  }
});

test('the half blocks above and below it don’t show, and what comes after them does', () => {
  for (const after of ['39', '0', '', '38;5;7', '97']) {
    const t = terminal(COPILOT);
    t.write(`\x1b[38;${NAVY}m▄\x1b[${after}mx`);
    assert.equal(t.cell(0).hidden, true);
    assert.equal(t.cell(1).hidden, false, `after ${after}`);
  }
});

test('a change that leaves the half blocks’ colour leaves them hidden', () => {
  const t = terminal(COPILOT);
  t.write(`\x1b[38;${NAVY}m▄\x1b[49m▄\x1b[48;5;39m▄`);
  assert.deepEqual([0, 1, 2].map(x => t.cell(x).hidden), [true, true, true]);
});

test('text Copilot hides itself stays hidden, whatever its colour', () => {
  const t = terminal(COPILOT);
  t.write(`\x1b[8;48;${NAVY};31ma\x1b[38;${NAVY}mb\x1b[32mc`);
  assert.deepEqual([0, 1, 2].map(x => t.cell(x).hidden), [true, true, true]);
});

test('text shows after a saved cursor brings the half blocks’ look back', () => {
  const t = terminal(COPILOT);
  t.write(`\x1b[38;${NAVY}m\x1b7\x1b[39m\x1b8▄\x1b[39mx`);
  assert.deepEqual([0, 1].map(x => t.cell(x).hidden), [true, false]);
});

test('the cursor, drawn inverse on the bar, shows', () => {
  const t = terminal(COPILOT);
  t.write(`\x1b[48;${NAVY};7mx\x1b[0;38;${NAVY}m▄\x1b[7mx`);
  assert.deepEqual(t.cell(0), { text: 'x', ...PLAIN });
  assert.deepEqual([1, 2].map(x => t.cell(x).hidden), [true, false]);
});

test('a long sequence loses nothing', () => {
  const t = terminal(COPILOT);
  t.write(`\x1b[48;${NAVY};${'31;'.repeat(26)}1mx`);
  assert.deepEqual(t.cell(0), { text: 'x', back: null, fore: 1, hidden: false, bold: true });
});

test('Copilot’s other colours stay', () => {
  const t = terminal(COPILOT);
  t.write('\x1b[48;2;20;27;35ma\x1b[0;48;5;20mb\x1b[0;58;2;20;27;34mc');
  assert.equal(t.cell(0).back, 0x141b23);
  assert.equal(t.cell(1).back, 20);
  assert.deepEqual(t.cell(2), { text: 'c', ...PLAIN });
});

test('other programs and agents keep that colour', () => {
  for (const tab of [{}, { running: { command: 'vim' } }, { running: { command: 'claude' } }, { running: { command: 'codex' } }]) {
    const t = terminal(tab);
    t.write(`\x1b[48;${NAVY};38;${NAVY}mx`);
    assert.deepEqual(t.cell(0), { text: 'x', back: 0x141b22, fore: 0x141b22, hidden: false, bold: false });
  }
});

test('after Copilot is gone, text shows again and hidden text of another program stays hidden', () => {
  const tab = { running: { command: 'copilot' } };
  const t = terminal(tab);
  t.write(`\x1b[38;${NAVY}m▄`);
  tab.running = null;
  t.write('\x1b[39mx\x1b[8ma\x1b[31mb');
  assert.deepEqual([1, 2, 3].map(x => t.cell(x).hidden), [false, true, true]);
});
