// Tests for the check a new team run starts with (src/Termilly.Desktop/wwwroot/js/teamstartcheck.js): offered for the
// folder, and never in place of one you typed or cleared.
// Run with: node --test tests/js/teamstartcheck.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostAnswers, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { form } = await import(`${js}teamstartform.js`);
const { offerCheck, typeCheck } = await import(`${js}teamstartcheck.js`);
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(resolve => setImmediate(resolve)); };

let draft = 1000;
/** A new goal in a folder. @param {string} folder */
const begin = folder => {
  sentToHost.length = 0;
  Object.assign(form, { draft: ++draft, folder, check: '', ownCheck: false, typedCheck: false });
  hostAnswers({ 'team:checkAsk': (/** @type {any} */ m) => ({ type: 'team:checkOffer', check: `check of ${m.folder}` }) });
};

test('the folder\'s check is put in the form, asked for once however often the page draws', async () => {
  begin('D:/a');
  let shown = 0;
  offerCheck(() => { shown++; });
  offerCheck(() => { shown++; });
  await settle();
  assert.equal(form.check, 'check of D:/a');
  assert.equal(form.typedCheck, false, 'an offered check is not kept as yours');
  assert.equal(shown, 1);
  assert.equal(sentToHost.filter(m => m.type === 'team:checkAsk').length, 1);
});

test('a check you typed or cleared while it was asked for stays', async () => {
  for (const mine of ['make test', '']) {
    begin('D:/b');
    offerCheck(() => {});
    typeCheck('m');
    typeCheck(mine);
    await settle();
    assert.equal(form.check, mine);
    assert.equal(form.typedCheck, true);
  }
});

test('another folder never keeps the offered check of the last one while its own is asked for', async () => {
  begin('D:/e');
  offerCheck(() => {});
  await settle();
  hostAnswers({});
  form.folder = 'D:/f';
  offerCheck(() => {});
  assert.equal(form.check, '');
});

test('an answer for a folder the form left is dropped', async () => {
  begin('D:/c');
  offerCheck(() => {});
  form.folder = 'D:/d';
  offerCheck(() => {});
  await settle();
  assert.equal(form.check, 'check of D:/d');
});
