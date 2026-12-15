// What Gift a star says came of it (js/giftstartext.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { starText } from '../../src/Termilly.Desktop/wwwroot/js/giftstartext.js';

test('a star says whose it is, when GitHub said', () => {
  assert.equal(starText({ starred: true, login: 'rosa' }), 'You starred Termilly as rosa. Thank you!');
  assert.equal(starText({ starred: true, login: null }), 'You starred Termilly. Thank you!');
});

test('a star given before is thanked for, not claimed as new', () => {
  assert.equal(starText({ starred: true, already: true, login: 'rosa' }), 'You already starred Termilly as rosa. Thank you!');
});

test('without gh, the browser is where to star it', () => {
  assert.match(starText({ starred: false }), /in your browser/);
});
