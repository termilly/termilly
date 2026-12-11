// The menu the logo on the window's status bar opens (js/appmenurules.js): its rows, in the order the user gave them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_MENU } from '../../src/Termilly.Desktop/wwwroot/js/appmenurules.js';

test('the rows are the ones asked for, in their order', () => {
  assert.deepEqual(APP_MENU.map(row => row.label), ['Settings', 'Open an issue', 'Docs', 'Changelog', 'GitHub', 'Discord', 'Check for an update']);
});

test('each row has an icon, and either opens a page of Termilly\'s or does something in the app', () => {
  for (const row of APP_MENU) {
    assert.ok(row.icon, row.label);
    assert.ok(row.command ? !row.url : /^https:\/\/(termilly\.com\/|github\.com\/termilly\/termilly\/|discord\.gg\/)/.test(row.url ?? ''), row.label);
  }
});

test('Discord\'s row shows Discord\'s own mark', () => {
  assert.equal(APP_MENU.find(row => row.label === 'Discord').icon, 'discord');
});
