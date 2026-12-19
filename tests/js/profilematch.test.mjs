// Tests for finding a shell by id or name (src/Termilly.Desktop/wwwroot/js/profilematch.js): layouts and the API.
// Run with: node --test tests/js/profilematch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { findProfile } = await import('../../src/Termilly.Desktop/wwwroot/js/profilematch.js');

const PROFILES = [
  { id: 'pwsh', name: 'PowerShell' },
  { id: 'powershell', name: 'Windows PowerShell' },
  { id: 'cmd', name: 'Command Prompt' },
];

test('an id wins over another shell named like it: powershell is Windows PowerShell, not PowerShell 7', () => {
  assert.equal(findProfile(PROFILES, 'powershell')?.id, 'powershell');
  assert.equal(findProfile(PROFILES, 'pwsh')?.id, 'pwsh');
});

test('a name finds its shell, ignoring case', () => {
  assert.equal(findProfile(PROFILES, 'command prompt')?.id, 'cmd');
  assert.equal(findProfile(PROFILES, 'Windows PowerShell')?.id, 'powershell');
});

test('nothing by that id or name finds nothing', () => {
  assert.equal(findProfile(PROFILES, 'fish'), undefined);
});
