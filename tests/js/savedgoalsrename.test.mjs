// Tests that a name typed in a saved goal's inline field in Settings › Teams survives the section being drawn again
// (clicking the open tab does that) and is what Save sends: through the section's own input and click handlers
// (src/Termilly.Desktop/wwwroot/js/settings/teams.js).
// Run with: node --test tests/js/savedgoalsrename.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

/** @type {(text: string) => void} */
let deliver = () => {};
/** @type {any[]} */
const sent = [];
const fromPage = text => {
  const message = JSON.parse(text);
  sent.push(message);
  if (message.requestId) queueMicrotask(() => deliver(JSON.stringify({ type: 'team:done', requestId: message.requestId, error: null })));
};

const loose = () => new Proxy({}, { get: (t, p) => (p in t || typeof p === 'symbol' ? t[p] : () => {}), set: (t, p, v) => { t[p] = v; return true; } });
/** An element that keeps what's put in it and the listeners added to it. */
const element = (id = '') => {
  const listeners = {};
  const el = {
    id, innerHTML: '', hidden: false, dataset: {}, style: loose(), value: '', children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    removeEventListener() {}, setAttribute() {}, getAttribute: () => null, append() {}, appendChild() {}, focus() {},
    querySelector: () => element(), querySelectorAll: () => [], closest: () => null, contains: () => false,
    getContext: () => ({ fillRect() {}, getImageData: () => ({ data: [0, 0, 0, 0] }), set fillStyle(v) {}, clearRect() {} }), get ownerDocument() { return globalThis.document; }, firstElementChild: null, nextElementSibling: null,
    listeners, content: null, parentElement: null, parentNode: null, offsetWidth: 0, offsetHeight: 0, scrollTop: 0, scrollHeight: 0, clientWidth: 0, clientHeight: 0,
  };
  const lenient = new Proxy(el, { get: (t, p) => (p in t || typeof p === 'symbol' || p === 'then' ? t[p] : () => element()), set: (t, p, v) => { t[p] = v; return true; } });
  el.content = lenient;
  el.parentElement = lenient;
  el.firstElementChild = lenient;
  el.nextElementSibling = lenient;
  return lenient;
};
/** @type {Record<string, ReturnType<typeof element>>} */
const byId = {};
globalThis.window = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, addEventListener() {}, external: { receiveMessage: cb => { deliver = cb; }, sendMessage: fromPage }, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.document = {
  defaultView: globalThis.window,
  documentElement: element('html'), body: element('body'), hasFocus: () => true, addEventListener() {},
  getElementById: id => (byId[id] ??= element(id)), createElement: () => element(), querySelector: () => element(), querySelectorAll: () => [],
};

globalThis.devicePixelRatio = 1;
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window.document = globalThis.document;
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.addEventListener = () => {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
globalThis.CSS = { escape: s => s };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };


const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { default: TEAMS } = await import(`${js}settings/teams.js`);
const { layer, body, page, setRedraw, SECTION } = await import(`${js}settings/page.js`);
const { teams } = await import(`${js}teamstate.js`);
const { savedGoals } = await import(`${js}savedgoals.js`);

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };
const target = (matches = {}) => ({ closest: selector => matches[selector] ?? null, matches: () => false, dataset: {} });
const click = matches => TEAMS.click({ target: target({ '.set-teams': {}, ...matches }) });

test('a name typed in the inline field is kept when a team click draws Settings again, and Save sends it', async () => {
  Object.assign(teams, { list: [{ id: 'full', name: 'Full team', members: [] }, { id: 'other', name: 'Other', members: [] }], runs: [], loaded: true });
  Object.assign(savedGoals, { list: [{ id: 'g1', name: 'Bump dependencies', teamId: 'full' }], loaded: true });
  layer.hidden = false;
  page.current = SECTION.teams;
  setRedraw(() => { body.innerHTML = TEAMS.html(); }); // as settings.js draws the open section
  sent.length = 0;

  click({ '[data-sg-rename]': { dataset: { sgId: 'g1' } } });
  assert.match(body.innerHTML, /data-sg-name value="Bump dependencies"/);

  const field = { ...target(), value: 'Typed name', matches: selector => selector === '[data-sg-name]' };
  TEAMS.input({ target: field });
  click({ '[data-tm-tab]': { dataset: { tmTab: 'teams' } } }); // the open tab clicked again: the redraw
  assert.match(body.innerHTML, /data-sg-name value="Typed name"/);

  click({ '[data-sg-save]': { dataset: { sgId: 'g1' } } });
  await settle();
  assert.deepEqual(sent.filter(m => m.type === 'savedGoals:rename').map(m => [m.id, m.name]), [['g1', 'Typed name']]);
});
