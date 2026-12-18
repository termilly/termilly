// Tests for reading why an agent stopped off its screen (src/Termilly.Desktop/wwwroot/js/agenterror.js).
// Run with: node --test tests/js/agenterror.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorIn, errorOnScreen } from '../../src/Termilly.Desktop/wwwroot/js/agenterror.js';

/** Copilot 1.0.129 signed out, after a prompt: its error line, then the sign-in line it keeps above its input box. */
const SIGNED_OUT = [
  '╰──────────────────────────────────╯',
  ' ● MCP Servers reloaded: 0 servers connected',
  ' ✗ You must be logged in to send messages. Please run /login',
  'Please use /login to sign in to use Copilot',
  ' ~/Development/termilly [⎇ main]          Run on: This computer ctrl+e change environment',
  '╻▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄',
  '┃  ',
  '╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀',
  ' ← open sidebar · Interactive · Manual Approval · / commands · ? help',
];

test('the reason is the newest line marked as an error, without its mark', () => {
  assert.equal(errorIn(SIGNED_OUT), 'You must be logged in to send messages. Please run /login');
  assert.equal(errorIn([' ✗ old one', 'words', '│ ✖ Rate limit exceeded │', '']), 'Rate limit exceeded', 'in a box, the newest');
});

test('no error line, or a mark with nothing after it, gives no reason', () => {
  assert.equal(errorIn(['Please use /login to sign in to use Copilot', ' ● done']), null);
  assert.equal(errorIn([' ✗ ']), null);
  assert.equal(errorIn([]), null);
});

test('a long reason is cut to a notification\'s length', () => {
  assert.equal(errorIn([`✗ ${'x'.repeat(500)}`])?.length, 300);
});

test('the screen is the rows in view, not the scrollback above', () => {
  const lines = ['✗ scrolled away', 'one', '✗ on screen', 'three'];
  const term = { rows: 3, buffer: { active: { baseY: 1, getLine: i => ({ translateToString: () => lines[i] }) } } };
  assert.equal(errorOnScreen(term), 'on screen');
  assert.equal(errorOnScreen({ ...term, buffer: { active: { baseY: 0, getLine: i => (i === 0 ? { translateToString: () => 'x' } : undefined) } } }), null);
});
