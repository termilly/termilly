// A page that accepts anything: every element lookup answers with an element that takes any call, so the panels that wire
// themselves to the page when they load (js/filepanel.js, js/todopanel.js, js/notepad.js, js/gitactions.js) can be imported
// in Node and their menus asked for. Not a DOM: nothing here can be read back.

import { mock } from 'node:test';

// Timers the panels start must not keep the test running.
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

/** An element that answers every property and call with another one. */
const any = () => new Proxy(function () {}, {
  get: (_t, key) => (key === Symbol.toPrimitive ? () => '' : key === 'length' ? 0 : key === 'then' ? undefined : any()),
  apply: () => any(),
  construct: () => any(),
  set: () => true,
});
const nothing = () => {};

Object.assign(globalThis, {
  window: { setTimeout, clearTimeout, addEventListener: nothing, external: { receiveMessage: nothing, sendMessage: nothing }, matchMedia: () => ({ matches: false, addEventListener: nothing }) },
  document: { documentElement: any(), body: any(), addEventListener: nothing, querySelector: any, querySelectorAll: () => [], getElementById: any, createElement: any, activeElement: null, defaultView: any() },
  localStorage: { getItem: () => null, setItem: nothing },
  matchMedia: () => ({ matches: false, addEventListener: nothing }),
  requestAnimationFrame: nothing, addEventListener: nothing, getComputedStyle: any,
  devicePixelRatio: 1, innerWidth: 1200, innerHeight: 800,
  ResizeObserver: class { observe() {} }, MutationObserver: class { observe() {} }, IntersectionObserver: class { observe() {} },
});
