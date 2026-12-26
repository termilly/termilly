// Tests for dragging the title bar's buttons while the logo opens them as tiles, a drawer or a panel
// (src/Termilly.Desktop/wwwroot/js/toolbardrag.js, quickbardrag.js): out of the form, back into it, and in over it.
// Run with: node --test tests/js/toolbarformdrag.test.mjs
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';
import { boxOf, formOrder, groups, hold, inForm, isOpen, kept, openFromLogo, openFromStatusBar, screen, setUp, state, WINDOW } from './dragpage.mjs';

const PANEL = { toolbarForm: 'panel' }, TILES = { toolbarForm: 'tiles' }, DRAWER = { toolbarForm: 'drawer' };
const panelBox = boxOf(0, 0, 280, WINDOW.height);
/** Out of a panel, over the right edge. */
const RIGHT = [1195, 400];

test('a group dragged inside the panel stays in it, and docks right at the window’s edges', () => {
  for (const [to, side] of /** @type {[number[], string][]} */ ([[[100, 400], 'top'], [[4, 400], 'left'], [[100, 796], 'bottom']])) {
    setUp(PANEL);
    screen.form = () => panelBox;
    hold(groups.main, 0).along(to);
    assert.deepEqual([kept().main.side, inForm(groups.main)], [side, side === 'top'], to.join());
  }
});

test('a group dragged out of a form and back into it keeps its place and the groups’ order', () => {
  setUp(PANEL, { main: { side: 'top', beside: 'right', at: 1 }, terminal: { side: 'top', beside: 'left', at: 0.25 } });
  screen.form = () => panelBox;
  const before = kept();
  hold(groups.terminal, 0).along(RIGHT, [1195, 500], [100, 250]);
  assert.deepEqual([kept(), inForm(groups.terminal)], [before, true]);
});

test('back where its button was it’s in the form again, though tiles and a drawer got shorter without it', () => {
  for (const settings of [TILES, DRAWER]) {
    setUp(settings);
    screen.form = () => boxOf(10, 38, 316, inForm(groups.main) ? 360 : 110);
    const before = kept();
    const held = hold(groups.main, 9, { inForm: boxOf(24, 320, 70, 54) });
    held.along(RIGHT, held.from);
    assert.deepEqual([kept(), inForm(groups.main)], [before, true]);
  }
});

test('let go in the form after a last move just outside it, a group is back in it; the other way round it docks', () => {
  setUp(TILES);
  screen.form = () => boxOf(10, 38, 316, inForm(groups.main) ? 360 : 110);
  const before = kept();
  let held = hold(groups.main, 0);
  held.move(RIGHT[0], RIGHT[1]);
  held.move(100, 404);
  assert.equal(inForm(groups.main), false);
  held.up(100, 390);
  assert.deepEqual([kept(), inForm(groups.main)], [before, true]);
  held = hold(groups.main, 0);
  held.move(300, 200);
  held.up(RIGHT[0], RIGHT[1]);
  assert.deepEqual([kept().main.side, held.off(RIGHT[0], RIGHT[1])[1]], ['right', 0]);
  // The system ending a drag says nothing of where it was.
  setUp(TILES);
  held = hold(groups.main, 0);
  held.move(RIGHT[0], RIGHT[1]);
  held.cancel(0, 0);
  assert.equal(kept().main.side, 'right');
});

test('a button at the window’s edge can be moved a little without docking', () => {
  setUp(PANEL);
  screen.form = () => panelBox;
  hold(groups.main, 3, { inForm: boxOf(12, 300, 255, 32), press: [14, 305] }).along([14, 315]);
  assert.equal(inForm(groups.main), true);
});

test('a button dragged out of a form is under the pointer on the new edge', () => {
  setUp(PANEL);
  screen.form = () => panelBox;
  const held = hold(groups.main, 4);
  held.along(RIGHT);
  assert.deepEqual([kept().main.side, held.off(1195, 400)[1]], ['right', 0]);
});

test('a docked group goes to the nearest edge, whatever form opens over it as it’s dragged', () => {
  for (const settings of [PANEL, TILES, DRAWER]) {
    setUp(settings, { main: { side: 'left', at: 0.2 } });
    screen.form = () => panelBox;
    const held = hold(groups.main, 0);
    held.move(60, 300);
    assert.deepEqual([kept().main.side, inForm(groups.main)], ['left', false]);
    held.move(100, 780);
    assert.equal(kept().main.side, 'bottom');
    // The form is what the top edge has.
    held.along([100, 5]);
    assert.deepEqual([kept().main.side, inForm(groups.main)], ['top', true]);
  }
});

test('the Quick bar’s row takes a drop only where a form leaves it in sight', () => {
  const pinned = (/** @type {number} */ width, /** @type {number[]} */ to) => {
    setUp(PANEL, { main: { side: 'right', at: 0.2 } });
    screen.form = () => panelBox;
    screen.row = () => boxOf(7, 700, width, 30);
    hold(groups.main, 0).along(to);
    return state.quickBar.length;
  };
  assert.equal(pinned(268, [100, 715]), 0, 'on the panel');
  assert.equal(pinned(268, [285, 715]), 0, 'just beside it, by a row it covers');
  assert.equal(pinned(400, [100, 715]), 0, 'on the panel, over a row that goes on');
  assert.equal(pinned(400, [285, 715]), 1, 'where the row goes on');
  assert.equal(pinned(400, [420, 740]), 1, 'near that part');
});

test('a row the form covers with its group in it takes no drop while the group is out either', () => {
  setUp(DRAWER);
  screen.form = () => boxOf(7, 37, 234, inForm(groups.main) ? 740 : 110);
  screen.row = () => boxOf(7, 740, 234, 30);
  const before = kept();
  const held = hold(groups.main, 0);
  held.move(RIGHT[0], RIGHT[1]);
  const ghosts = () => made.filter(el => el.className === 'qb-ghost').length;
  const shown = ghosts();
  // Offered a place there, its group would come back over the row and take the offer away again.
  held.along([100, 755]);
  assert.equal(ghosts(), shown);
  assert.deepEqual([kept(), state.quickBar.length], [before, 0]);
});

test('a place the Quick bar offers stays offered when the group going back moves the row', () => {
  // A dock along the bottom takes room under the sidebar, so the row is higher while a group is there.
  const higher = 40, x = 200;
  for (const [settings, main] of /** @type {[object, object][]} */ ([[TILES, { side: 'top' }], [TILES, { side: 'right', at: 0.2 }]])) {
    setUp({ ...settings }, { main });
    screen.form = () => boxOf(10, 38, 316, 110);
    screen.row = () => boxOf(7, 700 - (groups.main.dataset.side === 'bottom' ? higher : 0), 234, 30);
    const before = kept();
    let held = hold(groups.main, 0);
    held.move(600, 795);
    assert.equal(kept().main.side, 'bottom');
    for (const y of [665, 666, 667, 668]) {
      held.move(x, y);
      assert.deepEqual(kept(), before, `at ${y}`);
    }
    held.up(x, 668);
    assert.deepEqual([kept(), state.quickBar.length], [before, 1]);
    // Away from the row, where it was and where it is, the group follows again and nothing is pinned.
    held = hold(groups.main, 0);
    held.along([600, 795], [x, 665], [x, 640]);
    assert.deepEqual([kept().main.side, state.quickBar.length], ['bottom', 1]);
  }
});

test('a row the form covers once the group is back takes no drop where a dock moved it into sight', () => {
  // A dock on the left takes room beside the sidebar.
  const aside = 36;
  for (const main of [{ side: 'top' }, { side: 'right', at: 0.2 }]) {
    setUp(PANEL, { main });
    screen.form = () => panelBox;
    screen.row = () => boxOf(27 + (state.toolbar.side === 'left' ? aside : 0), 400, 234, 30);
    const held = hold(groups.main, 0);
    held.move(10, 400);
    assert.equal(kept().main.side, 'left');
    for (const x of [290, 291]) {
      held.move(x, 415);
      assert.deepEqual([kept().main.side, inForm(groups.main)], ['left', false], `at ${x}`);
    }
    held.up(291, 415);
    assert.deepEqual([kept().main.side, state.quickBar.length], ['left', 0]);
  }
});

test('a form the logo opened goes once a group is dragged out of it, at once when it covers where that went', () => {
  const HIDE_AFTER_MS = 700;
  for (const [to, side, stays] of /** @type {[number[], string, boolean][]} */ ([[[4, 400], 'left', false], [[100, 796], 'bottom', false], [RIGHT, 'right', true]])) {
    setUp(PANEL);
    screen.form = () => panelBox;
    openFromLogo();
    hold(groups.main, 0).along(to);
    assert.deepEqual([kept().main.side, isOpen()], [side, stays], side);
    mock.timers.tick(HIDE_AFTER_MS);
    assert.equal(isOpen(), false, side);
  }
});

test('a docked group let go nearer another edge than its last move goes to that one', () => {
  setUp(PANEL, { main: { side: 'left', at: 0.2 } });
  screen.form = () => panelBox;
  const held = hold(groups.main, 0);
  held.move(100, 103);
  assert.equal(kept().main.side, 'left');
  held.up(100, 97);
  assert.deepEqual([kept().main.side, inForm(groups.main)], ['top', true]);
});

test('a form has the groups left of the search box first, then by place, then in their saved order', () => {
  const order = ['rest', 'terminal'];
  const { main, terminal } = groups;
  setUp(TILES, { terminal: { side: 'top', beside: 'left', at: 1 }, main: { side: 'top', beside: 'right', at: 0 }, order });
  assert.deepEqual(formOrder().map((/** @type {any} */ g) => g === main), [false, true]);
  setUp(TILES, { terminal: { side: 'top', beside: 'right', at: 0.2 }, main: { side: 'top', beside: 'right', at: 0.8 }, order });
  assert.deepEqual(formOrder().map((/** @type {any} */ g) => g === terminal), [true, false]);
  setUp(TILES, { terminal: { side: 'top', beside: 'right', at: 0.5 }, main: { side: 'top', beside: 'right', at: 0.5 }, order });
  assert.deepEqual(formOrder().map((/** @type {any} */ g) => g === main), [true, false]);
});

test('in the bar the status bar’s logo opens, a small drag stays in the bar; at the window’s edge it docks', () => {
  for (const [to, side] of /** @type {[number[], string][]} */ ([[[900, 745], 'top'], [[900, 796], 'bottom'], [RIGHT, 'right']])) {
    setUp({ windowStatusBar: true });
    screen.form = () => boxOf(10, 734, 800, 38);
    hold(groups.main, 0, { press: [700, 750] }).along([to[0] === 900 ? 780 : to[0], to[1]]);
    assert.equal(kept().main.side, side, to.join());
  }
});

test('a group docked under the bar the status bar’s logo opens closes that bar', () => {
  setUp({ windowStatusBar: true });
  screen.form = () => boxOf(10, 734, 1100, 60);
  openFromStatusBar();
  assert.equal(isOpen(), true);
  hold(groups.main, 0).along([780, 796]);
  assert.deepEqual([kept().main.side, isOpen()], ['bottom', false]);
});
