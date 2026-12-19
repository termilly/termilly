// Tests for Add a Termilly computer (src/Termilly.Desktop/wwwroot/js/addcomputer.js): the address and the port typed, and
// Pair's spinner (busybutton.js); and for the port in Settings › Remote (settings/phone.js).
// Run with: node --test tests/js/addcomputer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { splitAddress, addressOf } = await import(`${js}/addcomputer.js`);
const { makeBusy } = await import(`${js}/busybutton.js`);
const { getSetting } = await import(`${js}/store.js`);
const { setSetting } = await import(`${js}/preferences.js`);
const { default: remote } = await import(`${js}/settings/phone.js`);

test('an address pasted with its port fills both boxes; one without leaves the port', () => {
  assert.deepEqual(splitAddress(' imac.local:18765 '), { address: 'imac.local', port: '18765' });
  assert.deepEqual(splitAddress('https://192.168.0.20:9000/'), { address: '192.168.0.20', port: '9000' });
  for (const alone of ['imac.local', '192.168.0.20', 'https://imac.local/', 'fe80::1', '']) assert.equal(splitAddress(alone), null, alone);
});

test('the host gets the address with the port box’s port, the usual one when it’s empty, or the one typed after the address', () => {
  assert.deepEqual(addressOf('imac.local', '18765'), { address: 'imac.local:18765' });
  assert.deepEqual(addressOf('https://imac.local/', ' '), { address: 'imac.local:8765' });
  assert.deepEqual(addressOf('imac.local:9000', '8765'), { address: 'imac.local:9000' });
  assert.deepEqual(addressOf('', '8765'), { address: '' });
});

test('a port that isn’t one is said before anything is tried', () => {
  for (const port of ['0', '65536', 'abc', '-1', '80.5']) assert.match(addressOf('imac.local', port).error ?? '', /from 1 to 65535/, port);
});

test('a busy button spins over its label and takes no clicks, then is as it was', () => {
  const button = globalThis.document.createElement('button');
  button.innerHTML = 'Pair';
  const done = makeBusy(button);
  assert.equal(button.disabled, true);
  assert.match(button.innerHTML, /btn-label">Pair<.*activity spin/);
  done();
  assert.deepEqual([button.disabled, button.innerHTML], [false, 'Pair']);
});

/** Types a port into Settings › Remote. @param {string} value */
function typePort(value) {
  const field = { value, matches: (/** @type {string} */ sel) => sel === '[data-phone-port]' };
  assert.equal(remote.change({ target: field }), true);
  return field;
}

test('Settings › Remote has the port while Remote access is on, even if it couldn’t start', () => {
  setSetting('phone.enabled', false);
  assert.ok(!remote.html().includes('data-phone-port'));
  setSetting('phone.enabled', true);
  assert.match(remote.html(), /data-phone-port type="number" min="1024" max="65535"/);
});

test('a port typed there is kept; one out of range puts the old one back', () => {
  setSetting('phone.port', 8765);
  typePort('9000');
  assert.equal(getSetting('phone.port'), 9000);
  for (const wrong of ['80', '70000', '', '9000.5']) assert.equal(typePort(wrong).value, '9000', wrong);
  assert.equal(getSetting('phone.port'), 9000);
});
