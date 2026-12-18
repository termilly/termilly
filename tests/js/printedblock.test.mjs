import test from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { lastPrintedBlock } = await import(`${js}/printedblock.js`);

/** Copilot's screen after /changelog, scrolled up by a row (Copilot 1.0.128). */
const CHANGELOG = [
  '┃ ● Ran 5 commands',
  '┃',
  '┃ All five ran successfully. No files changed.',
  '┃',
  '┃ ● Changelog for v1.0.128',
  '┃',
  '┃   - Add Agent Plugins 1.1 support, including portable hooks and skills.',
  '┃   - Switch to an available Copilot model when your current model is re  Jump to latest ↓  r your account.',
  '┃',
  '',
  ' ~                                                     Session: 4.48 AIC used',
  '╻▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄┃',
  '┃ ',
  '╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀ / commands · ? help',
];

test('the last block printed: its title, then its rows without their indent, the gutters or the jump button', () => {
  assert.equal(lastPrintedBlock(CHANGELOG), 'Changelog for v1.0.128\n\n'
    + '- Add Agent Plugins 1.1 support, including portable hooks and skills.\n'
    + '- Switch to an available Copilot model when your current model is re  r your account.');
});

test('before the command, the block before it; none on a screen with none', () => {
  assert.equal(lastPrintedBlock([...CHANGELOG.slice(0, 4), ...CHANGELOG.slice(9)]), 'Ran 5 commands\n\nAll five ran successfully. No files changed.');
  assert.equal(lastPrintedBlock(CHANGELOG.slice(10)), null);
});
