// Tests for dragging the title bar's buttons from edge to edge (src/Termilly.Desktop/wwwroot/js/toolbardrag.js) in a title
// bar that stays and in the bar the logo opens, where nothing but the edges and the Quick bar's row takes a group.
// Run with: node --test tests/js/toolbardrag.test.mjs
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { boxOf, groups, hold, isOpen, kept, openFromLogo, screen, setUp, state } from './dragpage.mjs';

const STYLES = Object.entries({ stays: { hideTitleBar: false }, bar: {} });
const round = (/** @type {number} */ n) => Math.round(n * 1000) / 1000;
const main = () => ({ ...kept().main, at: round(kept().main.at) });

test('a group dragged to another edge lands there, the button under the pointer', () => {
  for (const [name, settings] of STYLES) {
    setUp(settings);
    const held = hold(groups.main, 4);
    held.move(1190, 400);
    // 400 less four and a half buttons of 30, in a room of 800 less the group's 300.
    assert.deepEqual(main(), { side: 'right', beside: 'right', at: 0.53 }, name);
    assert.equal(held.off(1190, 400)[1], 0);
    held.move(600, 795);
    assert.deepEqual(main(), { side: 'bottom', beside: 'right', at: round(465 / 900) }, name);
    assert.equal(held.off(600, 795)[0], 0);
    held.along([10, 300]);
    assert.deepEqual([main(), groups.main.dataset.side], [{ side: 'left', beside: 'right', at: 0.33 }, 'left'], name);
  }
});

test('back on the top edge it goes to the side of the search box the pointer is on', () => {
  for (const [name, settings] of STYLES) {
    for (const [x, beside] of /** @type {const} */ ([[300, 'left'], [900, 'right']])) {
      setUp(settings, { main: { side: 'right', at: 0.2 } });
      hold(groups.main, 0).along([1100, 300], [x, 5]);
      assert.deepEqual([kept().main.side, kept().main.beside, groups.main.dataset.side], ['top', beside, 'top'], name);
    }
  }
});

test('a group dragged past another on its edge goes to its other side, and the saved order says so', () => {
  for (const [name, settings] of STYLES) {
    setUp(settings, { main: { side: 'right', at: 0.5 }, terminal: { side: 'right', at: 0 } });
    const held = hold(groups.terminal, 0);
    held.along([1190, 200], [1190, 760]);
    assert.deepEqual([kept().terminal.side, kept().terminal.at, kept().order], ['right', 1, ['rest', 'terminal']], name);
    hold(groups.terminal, 0).along([1190, 100], [1190, 5 + 15]);
    assert.deepEqual([kept().terminal.side, kept().order], ['right', ['terminal', 'rest']], name);
  }
});

test('a button dropped on the Quick bar is pinned there, its group and the order as they were', () => {
  for (const [name, settings] of STYLES) {
    setUp(settings);
    screen.row = () => boxOf(20, 700, 220, 30);
    const before = kept();
    // By way of another edge, and let go a little beside the row.
    hold(groups.terminal, 1).along([1190, 400], [250, 715]);
    assert.deepEqual([kept(), state.quickBar.length], [before, 1], name);
    // Off the row again it follows the pointer, and right at the window's edge it docks.
    const held = hold(groups.terminal, 1);
    held.along([100, 715], [100, 797]);
    assert.deepEqual([kept().terminal.side, state.quickBar.length], ['bottom', 1], name);
  }
});

test('a group let go is where the last move put it', () => {
  for (const [name, settings] of STYLES) {
    setUp(settings, { main: { side: 'left', at: 0.2 } });
    const held = hold(groups.main, 0);
    held.move(100, 103);
    held.up(100, 97);
    assert.equal(kept().main.side, 'left', name);
  }
});

test('the bar the logo opened stays as a group is dragged out of it', () => {
  setUp({});
  openFromLogo();
  hold(groups.main, 0).along([1190, 300]);
  mock.timers.tick(5000);
  assert.deepEqual([kept().main.side, isOpen()], ['right', true]);
});

test('a drag the system ends leaves the group where it was dragged, and pins nothing', () => {
  for (const [name, settings] of STYLES) {
    setUp(settings);
    screen.row = () => boxOf(20, 700, 220, 30);
    let held = hold(groups.main, 0);
    held.move(1190, 300);
    held.cancel(1190, 300);
    assert.equal(kept().main.side, 'right', name);
    const before = kept();
    held = hold(groups.main, 0);
    held.move(100, 715);
    held.cancel(100, 715);
    assert.deepEqual([kept(), state.quickBar.length], [before, 0], name);
  }
});
