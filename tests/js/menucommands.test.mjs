// Tests for the menu bar's commands (C#: MenuCommands) being the shortcuts' own (src/Termilly.Desktop/wwwroot/js/keymap.js).
// Run with: node --test tests/js/menucommands.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { MENU_COMMAND } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');
const { KEYMAP } = await import('../../src/Termilly.Desktop/wwwroot/js/keymap.js');

/** Their keys are fixed, so Settings › Keyboard doesn't have them. @type {string[]} */
const FIXED_KEYS = [MENU_COMMAND.fontLarger, MENU_COMMAND.fontSmaller, MENU_COMMAND.fontReset, MENU_COMMAND.selectAllText];

test('every command of the menu bar but the text size ones and Select All is a shortcut', () => {
  const shortcuts = KEYMAP.map(([id]) => id);
  assert.deepEqual(MENU_COMMAND.all.filter(id => !shortcuts.includes(id)), FIXED_KEYS);
});

test('the ids are the ones users’ settings have', () => {
  assert.deepEqual(KEYMAP.map(([id]) => id), [
    'newTerminal', 'closeTerminal', 'renameTerminal', 'splitRight', 'splitDown', 'suggestions', 'selectAll', 'broadcastWorkspace',
    'newWorkspace', 'toggleSidebar', 'workspaceView', 'nextNeedingMe', 'inbox', 'agentChanges', 'search', 'commandHistory', 'previousPrompt',
    'nextPrompt', 'hints', 'scratch', 'notepad', 'todo', 'schedules', 'clips', 'snippets', 'files', 'git', 'goTo', 'settings',
  ]);
});
