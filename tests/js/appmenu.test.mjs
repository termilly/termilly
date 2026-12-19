// The menu the logo on the window's status bar opens (js/appmenurules.js): its rows, in the order the user gave them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_MENU } from '../../src/Termilly.Desktop/wwwroot/js/appmenurules.js';

test('the rows are the ones asked for, in their order', () => {
  assert.deepEqual(APP_MENU.map(row => row.label), ['Settings', 'Open an issue', 'Docs', 'Changelog', 'GitHub', 'Star Termilly', 'Social', 'Check for an update']);
});

/** Social's rows. */
const social = () => APP_MENU.find(row => row.label === 'Social').rows;

test('Social opens Discord, LinkedIn, Reddit and Product Hunt', () => {
  assert.deepEqual(social().map(row => row.label), ['Discord', 'LinkedIn', 'Reddit', 'Product Hunt']);
  assert.deepEqual(social().map(row => row.url), ['https://discord.gg/5pqWUdMCeN', 'https://www.linkedin.com/company/termilly', 'https://www.reddit.com/r/termilly/', 'https://www.producthunt.com/products/termilly']);
});

test('each row has an icon, and opens a submenu, a page of Termilly\'s or does something in the app', () => {
  for (const row of [...APP_MENU, ...social()]) {
    assert.ok(row.icon, row.label);
    if (row.rows) assert.ok(!row.url && !row.command, row.label);
    else assert.ok(row.command ? !row.url : /^https:\/\/(termilly\.com\/|github\.com\/termilly\/termilly\/|discord\.gg\/|www\.linkedin\.com\/company\/termilly$|www\.reddit\.com\/r\/termilly\/$|www\.producthunt\.com\/products\/termilly$)/.test(row.url ?? ''), row.label);
  }
});

test('Discord, LinkedIn, Reddit and Product Hunt show their own marks', () => {
  assert.deepEqual(social().map(row => row.icon), ['discord', 'linkedin', 'reddit', 'productHunt']);
});
