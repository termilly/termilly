// Tests for macOS's text keys in a terminal (src/Termilly.Desktop/wwwroot/js/mactextkeys.js): what the shell gets for
// Option and Cmd with the arrows and Backspace, and which keys stay with the others.
// Run with: node --test tests/js/mactextkeys.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { macTextKey, macTextKeyHook } from '../../src/Termilly.Desktop/wwwroot/js/mactextkeys.js';

const key = (name, mods = {}) => ({ key: name, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });

test('Option+Left/Right move a word, as readline and zsh know it', () => {
  assert.equal(macTextKey(key('ArrowLeft', { altKey: true })), '\x1bb');
  assert.equal(macTextKey(key('ArrowRight', { altKey: true })), '\x1bf');
});

test('Cmd+Left/Right go to the line\'s start and end', () => {
  assert.equal(macTextKey(key('ArrowLeft', { metaKey: true })), '\x01');
  assert.equal(macTextKey(key('ArrowRight', { metaKey: true })), '\x05');
});

test('Option+Backspace deletes the word before the cursor, Cmd+Backspace the line before it', () => {
  assert.equal(macTextKey(key('Backspace', { altKey: true })), '\x1b\x7f');
  assert.equal(macTextKey(key('Backspace', { metaKey: true })), '\x15');
});

test('Shift (selecting), Ctrl, Cmd+Option (moving between panes) and other keys are left alone', () => {
  for (const mods of [{}, { shiftKey: true, altKey: true }, { shiftKey: true, metaKey: true }, { ctrlKey: true }, { ctrlKey: true, altKey: true }, { metaKey: true, altKey: true }]) {
    assert.equal(macTextKey(key('ArrowLeft', mods)), null, JSON.stringify(mods));
  }
  assert.equal(macTextKey(key('ArrowUp', { altKey: true })), null, 'Option+Up still moves between panes');
  assert.equal(macTextKey(key('Backspace')), null);
  assert.equal(macTextKey(key('b', { altKey: true })), null);
});

test('The hook types it once, on keydown, and keeps the key from xterm', () => {
  const typed = [];
  const term = { input: (data, user) => typed.push([data, user]) };
  let prevented = 0;
  const event = (type, mods) => ({ ...key('ArrowLeft', mods), type, preventDefault: () => prevented++ });
  assert.equal(macTextKeyHook(term, event('keydown', { altKey: true })), false);
  assert.equal(macTextKeyHook(term, event('keyup', { altKey: true })), false);
  assert.equal(macTextKeyHook(term, event('keydown', {})), true);
  assert.deepEqual(typed, [['\x1bb', true]]);
  assert.equal(prevented, 1);
});
