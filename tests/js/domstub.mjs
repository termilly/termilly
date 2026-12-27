// A page for Node that records instead of drawing: elements keep their children, text and listeners, and a menu the app
// shows can be read back and its rows clicked, so a test can fire a panel's own contextmenu handler and pick what the
// user would pick (js/filepanel.js, js/todopanel.js, js/notepad.js, js/gitactions.js load and wire themselves here).
// Not a DOM: layout, focus and selectors beyond the few the panels ask for are not there.
import { mock } from 'node:test';

// Timers the panels start must not keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
// A page's timer with no delay is due at once; the test clock's never would be, and would hold up those after it.
const { setTimeout: mocked } = globalThis;
globalThis.setTimeout = /** @type {any} */ ((/** @type {() => void} */ fn, ms = 0, /** @type {any[]} */ ...args) => mocked(fn, ms, ...args));

/** The module a call came from, by its file name (the elements a module makes carry it). */
const originOf = () => /** @type {string} */ (new Error().stack?.split('\n').slice(2).map(l => /\/js\/([\w-]+\.js)/.exec(l)?.[1]).find(Boolean) ?? '');
const nothing = () => {};
/** Whether one of a menu's children is a line between its groups. @param {any} el */
const isLine = el => el.className === 'menu-separator';
const rect = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };

/** An element put somewhere else is no longer where it was. @param {any} el */
const leave = el => {
  const among = el.parentElement?.children;
  if (among?.includes(el)) among.splice(among.indexOf(el), 1);
};

/** Every element made, so a test can find the one a module wired. @type {any[]} */
export const made = [];

/** @param {string} tag @param {string} origin @param {string} key */
function element(tag, origin, key = '') {
  const listeners = /** @type {Record<string, Function[]>} */ ({});
  const queried = /** @type {Map<string, any>} */ (new Map());
  const classes = new Set();
  const el = {
    tag, origin, key, listeners, children: /** @type {any[]} */ ([]), childNodes: [], dataset: {}, attrs: /** @type {Record<string, string>} */ ({}),
    className: '', innerHTML: '', hidden: false, disabled: false, isConnected: false, parentElement: null, text: '', value: '', title: '',
    style: new Proxy({}, { get: (t, p) => (p in t ? t[p] : typeof p === 'symbol' ? undefined : () => ''), set: (t, p, v) => { t[p] = v; return true; } }),
    classList: { add: (/** @type {string[]} */ ...n) => n.forEach(c => classes.add(c)), remove: (/** @type {string[]} */ ...n) => n.forEach(c => classes.delete(c)), toggle: (/** @type {string} */ c, /** @type {boolean} */ on) => { if (on ?? !classes.has(c)) classes.add(c); else classes.delete(c); return classes.has(c); }, contains: (/** @type {string} */ c) => classes.has(c) },
    get textContent() { return el.text; }, set textContent(v) { el.text = v; },
    get ownerDocument() { return globalThis.document; }, get nextElementSibling() { return null; }, get firstElementChild() { return el.children[0] ?? el.querySelector(':first-child'); }, get content() { return el.querySelector(':content'); }, get lastElementChild() { return el.querySelector(':last-child'); },
    addEventListener: (/** @type {string} */ type, /** @type {Function} */ fn) => { (listeners[type] ??= []).push(fn); },
    removeEventListener: nothing, setAttribute: (/** @type {string} */ k, /** @type {string} */ v) => { el.attrs[k] = v; }, getAttribute: (/** @type {string} */ k) => el.attrs[k] ?? null,
    append: (/** @type {any[]} */ ...nodes) => { for (const n of nodes) if (typeof n === 'object') { leave(n); n.parentElement = lenient; n.isConnected = el.isConnected; el.children.push(n); } },
    insertBefore: (/** @type {any} */ node, /** @type {any} */ next) => { el.append(node); const at = el.children.indexOf(next); if (at >= 0) el.children.splice(at, 0, ...el.children.splice(el.children.indexOf(node), 1)); },
    insertAdjacentHTML: nothing, focus: nothing, blur: nothing, scrollIntoView: nothing, getBoundingClientRect: () => rect, contains: () => false, closest: () => null, matches: () => false,
    querySelectorAll: () => [], getContext: () => null, remove: () => { const among = el.parentElement?.children; if (among?.includes(lenient)) among.splice(among.indexOf(lenient), 1); el.isConnected = false; el.parentElement = null; },
    querySelector: (/** @type {string} */ sel) => { if (!queried.has(sel)) { const c = element('div', origin, sel); c.parentElement = lenient; queried.set(sel, c); } return queried.get(sel); },
    /** Runs the listeners of an event, as the page would. */
    dispatch: (/** @type {string} */ type, /** @type {any} */ e = {}) => { const ev = { target: el, preventDefault: nothing, stopPropagation: nothing, ...e, type }; for (const fn of listeners[type] ?? []) fn(ev); },
    click: () => el.dispatch('click'),
  };
  el.appendChild = el.append;
  el.classList.add();
  // Anything else a module asks an element for answers with a function that returns another element.
  const lenient = new Proxy(el, { get: (t, p) => (p in t || typeof p === 'symbol' || p === 'then' ? t[p] : () => element('div', origin)), set: (t, p, v) => { t[p] = v; return true; } });
  made.push(lenient);
  return lenient;
}

const byKey = /** @type {Map<string, any>} */ (new Map());
const memo = (/** @type {string} */ key) => { if (!byKey.has(key)) byKey.set(key, element('div', originOf(), key)); return byKey.get(key); };
const html = element('html', '');
const body = element('body', '');
body.isConnected = true;
const sent = /** @type {any[]} */ ([]);

Object.assign(globalThis, {
  window: { setTimeout, clearTimeout, addEventListener: nothing, external: { receiveMessage: nothing, sendMessage: (/** @type {string} */ text) => sent.push(JSON.parse(text)) }, matchMedia: () => ({ matches: false, addEventListener: nothing }) },
  document: { documentElement: html, body, addEventListener: nothing, querySelector: memo, querySelectorAll: () => [], getElementById: memo, createElement: (/** @type {string} */ tag) => element(tag, originOf(), tag), activeElement: null, defaultView: null, hasFocus: () => true, getSelection: () => null },
  localStorage: { getItem: () => null, setItem: nothing },
  matchMedia: () => ({ matches: false, addEventListener: nothing }),
  requestAnimationFrame: nothing, cancelAnimationFrame: nothing, addEventListener: nothing, getComputedStyle: () => ({ getPropertyValue: () => '' }),
  devicePixelRatio: 1, innerWidth: 1200, innerHeight: 800, CSS: { escape: (/** @type {string} */ s) => s },
  ResizeObserver: class { observe() {} disconnect() {} }, MutationObserver: class { observe() {} disconnect() {} }, IntersectionObserver: class { observe() {} disconnect() {} },
});
globalThis.document.defaultView = globalThis.window;

/** What the page sent the host, in order. */
export const sentToHost = sent;

/**
 * The element a module wired: made by `origin` (its file name) and found by the selector it was looked up with, or by its tag.
 * @param {string} origin
 * @param {string} key
 */
export const wired = (origin, key, type = 'contextmenu') => {
  const found = made.find(e => e.origin === origin && e.key === key && e.listeners[type]);
  if (!found) throw new Error(`${origin} wired no ${key} with a ${type} listener`);
  return found;
};

/**
 * What the right-click on an element would carry: the target answers closest() with the elements given, by selector.
 * @param {Record<string, any>} closest
 * @param {{ x?: number, y?: number }} [at]
 */
export const rightClick = (closest, at = {}) => ({
  target: { closest: (/** @type {string} */ sel) => closest[sel] ?? null, matches: () => false, dataset: {} },
  clientX: at.x ?? 1, clientY: at.y ?? 1, ctrlKey: false, shiftKey: false,
});

/** A row the app can find by data attributes. @param {Record<string, string>} data */
export const row = data => ({ dataset: data, matches: () => false, closest: () => null });

/** The menus open now, the newest last. */
const openMenus = () => body.children.filter((/** @type {any} */ m) => m.isConnected && m.className.includes('context-menu'));
/** The rows of the newest open menu, by label. */
const menuRows = () => (openMenus().at(-1)?.children ?? []).filter((/** @type {any} */ r) => r.tag === 'button');
const labelOf = (/** @type {any} */ r) => r.querySelector('.menu-label').text;
/** The labels of the newest open menu, in order. */
export const menuLabels = () => menuRows().map(labelOf);
/** The newest open menu's rows and lines, in order: a line is '-', a picked or checked row starts with '*'. */
export const menuShape = () => (openMenus().at(-1)?.children ?? []).filter((/** @type {any} */ r) => isLine(r) || r.tag === 'button').map((/** @type {any} */ r) => (isLine(r) ? '-' : `${r.attrs['aria-checked'] === 'true' ? '*' : ''}${labelOf(r)}`));
/** Clicks a row of the newest open menu, as the user would. @param {string} label */
export const clickMenuRow = label => {
  const r = menuRows().find((/** @type {any} */ x) => labelOf(x) === label);
  if (!r) throw new Error(`no "${label}" in the menu: ${menuLabels().join(', ')}`);
  r.click();
};
/** Closes every menu: a test starts from none. */
export const closeMenus = () => { for (const m of openMenus()) m.remove(); };

/**
 * Answers what the page sends the host: `handlers` by message type return the answer's fields (its type is `github:result`
 * unless it says), delivered as the host would, in a later turn. Messages with no handler are just recorded.
 * @param {Record<string, (message: any) => Record<string, unknown> | undefined>} handlers
 */
export const hostAnswers = handlers => {
  globalThis.window.external.sendMessage = async (/** @type {string} */ text) => {
    const message = JSON.parse(text);
    sent.push(message);
    const answer = handlers[message.type]?.(message);
    if (!answer) return;
    const { receiveFromHost } = await import('../../src/Termilly.Desktop/wwwroot/js/host.js');
    receiveFromHost({ type: 'github:result', error: null, ...answer, requestId: message.requestId });
  };
};

/** What the page put on the clipboard. @type {string[]} */
export const copied = [];
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (/** @type {string} */ t) => { copied.push(t); } }, userAgent: '', platform: '' }, configurable: true });
globalThis.window.navigator = globalThis.navigator;
