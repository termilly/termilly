// @ts-check
// Tests for how a closed terminal goes (src/Termilly.Desktop/wwwroot/js/terminalleaving.js): only when it's picked in
// Settings and the terminal is on screen, its pane stays over the layout until its animation ends or the next change.
// Run with: node --test tests/js/terminalleaving.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

let reducedMotion = false;
globalThis.matchMedia = /** @type {any} */ (() => ({ matches: reducedMotion, addEventListener() {} }));
const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { leavingOf, dissolveShapes, blocksOf } = await import(`${js}terminalleaving.js`);
const { finishMoves } = await import(`${js}layoutmotion.js`);
const { state } = await import(`${js}store.js`);
const { endTerminal } = await import(`${js}terminals.js`);
const { SETTING_VALUES } = await import(`${js}constants.js`);
const { default: LAYOUT } = await import(`${js}settings/appearancelayout.js`);
const { terminalClose } = SETTING_VALUES;

const SIZE = { width: 800, height: 400 };

/** A closing terminal in the workspace in front. @param {{ hidden?: boolean, inLayer?: boolean, front?: boolean }} [how] */
function closing({ hidden = false, inLayer = true, front = true } = {}) {
  const log = /** @type {string[]} */ ([]);
  const classes = new Set(['pane', 'focused', ...(hidden ? ['tab-hidden'] : [])]);
  const listeners = /** @type {Record<string, Function[]>} */ ({});
  const played = /** @type {any[]} */ ([]);
  const pane = /** @type {any} */ ({
    style: {}, classList: { contains: (/** @type {string} */ c) => classes.has(c), add: (/** @type {string} */ c) => classes.add(c), remove: (/** @type {string} */ c) => classes.delete(c) },
    getBoundingClientRect: () => ({ left: 210, top: 60, ...SIZE }), append() {}, remove: () => log.push('removed'),
    animate(/** @type {any} */ frames, /** @type {any} */ timing) {
      played.push({ frames, timing });
      return { addEventListener: (/** @type {string} */ type, /** @type {Function} */ f) => (listeners[type] ??= []).push(f), cancel() {} };
    },
  });
  const layer = /** @type {any} */ ({
    classList: { contains: (/** @type {string} */ c) => c === 'active' && front }, parentElement: { classList: { contains: () => false } }, getAnimations: () => [],
    contains: () => inLayer, getBoundingClientRect: () => ({ left: 200, top: 50, width: 1000, height: 500 }), append: () => log.push('shown'),
  });
  return { layer, tab: /** @type {any} */ ({ id: 't', view: { el: pane } }), pane, classes, log, played, finish: () => listeners.finish.forEach(f => f()) };
}

beforeEach(() => {
  reducedMotion = false;
  Object.assign(state.settings.interface, { layoutAnimation: true, terminalClose: terminalClose.dissolve });
  finishMoves();
});

test('gone at once: not picked, animations off, less motion asked for, or not on screen', () => {
  const none = (/** @type {Parameters<typeof closing>[0]} */ how) => { const c = closing(how); return leavingOf(c.layer, c.tab) === null; };
  assert.ok(!none({}), 'it plays when picked');
  assert.ok(none({ hidden: true }), 'behind another tab');
  assert.ok(none({ inLayer: false }), 'in a window of its own');
  assert.ok(none({ front: false }), 'in another workspace');
  for (const way of [terminalClose.none, undefined, 'explode']) {
    state.settings.interface.terminalClose = way;
    assert.ok(none({}), String(way));
  }
  state.settings.interface.terminalClose = terminalClose.switchOff;
  reducedMotion = true;
  assert.ok(none({}), 'less motion');
  reducedMotion = false;
  state.settings.interface.layoutAnimation = false;
  assert.ok(none({}), 'panel animations off');
});

for (const way of [terminalClose.switchOff, terminalClose.dissolve]) {
  test(`${way}: the pane stays where it was, out of reach, and goes once when it's over`, () => {
    state.settings.interface.terminalClose = way;
    const c = closing();
    const leaving = leavingOf(c.layer, c.tab);
    assert.ok(leaving && leaving.wait > 0, 'the others wait for it');
    leaving.play(() => c.log.push('gone'));
    assert.deepEqual([c.pane.style.left, c.pane.style.top, c.pane.style.width], ['10px', '10px', '800px']);
    assert.ok(c.pane.inert && c.classes.has('leaving') && !c.classes.has('focused'));
    assert.deepEqual(c.log, ['shown']);
    c.finish();
    finishMoves();
    assert.deepEqual(c.log, ['shown', 'removed', 'gone']);
  });
}

test('the next change ends it at once', () => {
  const c = closing();
  leavingOf(c.layer, c.tab)?.play(() => c.log.push('gone'));
  finishMoves();
  assert.deepEqual(c.log, ['shown', 'removed', 'gone']);
});

test('nothing is typed into a closed terminal on its way out: a paste still coming would start its shell again', () => {
  const term = { options: { disableStdin: false } };
  endTerminal(/** @type {any} */ ({ id: 't', view: { term } }));
  assert.equal(term.options.disableStdin, true);
});

test('dissolving starts whole, only loses blocks, and ends with none', () => {
  const count = (/** @type {string} */ shape) => shape.split('z').length - 1;
  const counts = dissolveShapes(SIZE).map(count);
  assert.equal(counts[0], blocksOf(SIZE).length);
  assert.equal(counts.at(-1), 0);
  assert.ok(counts.every((n, i) => !i || n <= counts[i - 1]));
});

test('a large terminal has larger blocks, not many more', () => {
  assert.ok(blocksOf({ width: 3800, height: 2000 }).length < 700);
});

test('Settings lists every way, under Panel animations and greyed out without them', () => {
  const html = LAYOUT.html().split('<h4>Animations</h4>')[1].split('</section>')[0];
  const choice = html.split('data-setting="interface.terminalClose"')[1].split('</button></span>')[0];
  assert.deepEqual([...choice.matchAll(/data-value="(\w+)"/g)].map(m => m[1]), [...terminalClose.all]);
  assert.match(html, /data-needs="interface\.layoutAnimation">\s*<div class="set-label"><div class="set-name">Closing a terminal/);
});
