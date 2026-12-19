// Tests that Enter and Space open and close "Termilly adds this" through Settings as it is wired (js/settings.js): the
// key goes to the key listeners on its way (window, document, Settings), and only if none cancels it does the button's click happen, as in a
// browser. Run with: node --test tests/js/teaminstructionskeys.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

/** The key listeners put on the window and the document. */
const globalKeys = { keydown: [], keyup: [], keypress: [] };
for (const owner of [globalThis, globalThis.window, globalThis.document]) {
  owner.addEventListener = (type, fn) => { globalKeys[type]?.push(fn); };
}

globalThis.window.getComputedStyle = globalThis.getComputedStyle;
const js = '../../src/Termilly.Desktop/wwwroot/js/';
await import(`${js}settings.js`);
const { layer, body, page, SECTION } = await import(`${js}settings/page.js`);
const { teams } = await import(`${js}teamstate.js`);
const form = await import(`${js}teamform.js`);

/** Presses a key on the focused element; true when nothing cancelled it, so the browser would click the button. */
function press(key, target) {
  let cancelled = false;
  const event = { key, code: key === ' ' ? 'Space' : key, target, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false,
    preventDefault: () => { cancelled = true; }, stopPropagation() {}, stopImmediatePropagation() {} };
  for (const type of ['keydown', 'keypress', 'keyup']) {
    for (const fn of [...globalKeys[type], ...[body, layer].flatMap(e => e.listeners[type] ?? [])]) fn({ ...event, type });
  }
  return !cancelled;
}

/** The "Termilly adds this" row as the page holds it, inside Settings. */
function contractRow() {
  const attrs = { 'aria-expanded': 'false' };
  const content = { hidden: true };
  const head = {
    attrs, content, dataset: {}, matches: () => false, querySelector: () => null, nextElementSibling: content,
    setAttribute: (k, v) => { attrs[k] = v; },
    closest: selector => (['[data-tm-contract]', '.set-teams', '#settings-layer'].includes(selector) ? head : null),
  };
  return head;
}

test('Enter and Space open and close Termilly\'s part, and the row keeps focus', async () => {
  const builder = { role: 'builder', agent: 'claude', model: '', starts: 'one per task' };
  Object.assign(teams, {
    list: [{ id: 'mine', name: 'Mine', members: [builder], asks: { plan: true, land: true, goal: true } }],
    roles: [{ role: 'builder', current: { version: 1, release: '1.11.0', text: 'Ours.' }, earlier: [], termilly: 'You are a builder.' }],
    loaded: true,
  });
  layer.hidden = false;
  page.current = SECTION.teams;
  form.editTeam('mine');
  const head = contractRow();
  globalThis.document.activeElement = head;
  body.innerHTML = 'as drawn'; // a redraw would replace this, and the focused row with it

  for (const [key, expanded] of [['Enter', true], [' ', false], [' ', true], ['Enter', false]]) {
    assert.ok(press(key, head), `${key} was cancelled`);
    body.dispatch('click', { target: head });
    await new Promise(r => setImmediate(r));
    assert.deepEqual([head.attrs['aria-expanded'], head.content.hidden], [String(expanded), !expanded]);
    assert.equal(body.innerHTML, 'as drawn');
    assert.equal(globalThis.document.activeElement, head);
  }
});

test('the row is a button, closed when the editor opens', async () => {
  await form.clickForm(/** @type {any} */ ({ closest: s => (s === '[data-tm-instr]' ? { dataset: { tmInstr: '0' } } : null) }));
  const main = { innerHTML: '', querySelectorAll: () => [] };
  form.drawForm(/** @type {any} */ (main));
  assert.match(main.innerHTML, /<button type="button" class="tm-contract-head" data-tm-contract aria-expanded="false">/);
  assert.match(main.innerHTML, /class="tm-contract-body" hidden><p>You are a builder\.<\/p>/);
});
