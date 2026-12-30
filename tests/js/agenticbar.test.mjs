// @ts-check
// Tests for the workspaces' bar and the small bars in Agentic (js/agenticbarrules.js, js/agenticbar.js): what a saved one
// becomes, which items are small bars, where a dragged bar lands, how far the chat moves, and when the sidebar is away.
// Run with: node --test tests/js/agenticbar.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

/** The observers made, so a test can tell one a width. @type {((entries: any[]) => void)[]} */
const observers = [];
/** @type {any} */ (globalThis).ResizeObserver = class { /** @param {any} tell */ constructor(tell) { observers.push(tell); } observe() {} unobserve() {} disconnect() {} };
/** @type {any} */ (globalThis.window).requestAnimationFrame = () => 0;

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { SETTING_VALUES, AGENT_KIND, AGENT_STATE, COMPACT_KIND } = await import(`${js}constants.js`);
const { barFrom, besideBars, smallBars, withItem, withoutItem, withItemMoved, keptOpen, placeNow, placedAt, isShut, keptIn, landingAt, shiftOf, listed, peekSides, withDocked, isDocked, smallLandingAt, DOCK, PLACE, LOOK, ALIGN } = await import(`${js}agenticbarrules.js`);
const { agenticBar, setAgenticBar } = await import(`${js}agenticbarstate.js`);
const { isSidebarAway } = await import(`${js}agenticaway.js`);
const { toggleSidebar } = await import(`${js}sidebarform.js`);
const { addEntries, lookEntries, smallEntries, spacesEntries } = await import(`${js}agenticbarmenu.js`);
const { chatSides, setChatSides } = await import(`${js}focussidelayout.js`);
const { SIDE_ITEM, FORM, sideOf, formOf, withForm } = await import(`${js}focussiderules.js`);
const { setWorkspaceView } = await import(`${js}panes.js`);
const { WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
const { shelfHtml } = await import(`${js}agenticbarhtml.js`);
const { itemHtml } = await import(`${js}focussideitems.js`);
await import(`${js}focuschat.js`);
await import(`${js}viewswitch.js`);

const { terminals, changes, todo, notepad, contents, plan, schedules } = SIDE_ITEM;
/** @param {string[]} left @param {string[]} right */
const sides = (left, right) => ({ left, right, forms: {} });
const NONE = sides([], []);
const WIDE_ROOM = 1500, NARROW_ROOM = 900;
const element = () => globalThis.document.createElement('div');
/** @type {any} */ let ws;

/** The workspace is this wide now. @param {number} width */
const roomIs = width => { for (const tell of observers) tell([{ contentRect: { width } }]); };
const drawn = (/** @type {string} */ mark) => made.findLast(el => el.tag === 'template' && el.innerHTML.includes(mark))?.innerHTML ?? '';
const row = (/** @type {any[]} */ entries, /** @type {string} */ label) => entries.find(entry => entry.label === label);

beforeEach(() => {
  made.length = 0;
  observers.length = 0;
  state.tabs.clear();
  state.chatSides = {};
  state.agenticBar = {};
  state.sidebar.open = true;
  const { interface: look } = state.settings;
  state.settings.interface = { ...look, layout: SETTING_VALUES.layout.normal, focusChatWidth: SETTING_VALUES.focusChatWidth.normal, focusChatSides: SETTING_VALUES.focusChatSides.contents };
  state.tabs.set('lead', {
    id: 'lead', wsId: 'w', name: 'lead', title: '', tags: [], compactView: SETTING_VALUES.agentView.detailed, interactive: 'claude', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.idle, line: '' },
    compact: { el: element(), lines: [{ key: 'p', kind: COMPACT_KIND.prompt, text: 'Fix the cart' }, { key: 'r', kind: COMPACT_KIND.reply, text: 'Done' }] },
    view: { el: element(), body: element(), term: { focus() {}, scrollToBottom() {}, buffer: { active: { viewportY: 0, baseY: 0 } } } },
  });
  ws = { id: 'w', name: 'shop <1>', color: '#58a6ff', cwd: null, focusId: 'lead', root: { kind: 'leaf', tabId: 'lead' } };
  state.workspaces = [ws, { id: 'x', name: 'docs', color: '#3fb950', cwd: null, root: null }];
  state.activeId = 'w';
  setWorkspaceView(ws, WORKSPACE_VIEW.tiles);
});

/** The workspace in a view, this wide. @param {string} view @param {number} [width] */
function show(view, width = WIDE_ROOM) {
  setWorkspaceView(ws, view);
  roomIs(width);
}

test('nothing or nonsense saved is the bar as at first, and what is known is kept', () => {
  const first = barFrom(null);
  assert.deepEqual([first.place, first.look, first.align, first.shut, first.gone, first.sidebar], [PLACE.bottom, LOOK.row, ALIGN.center, true, false, false]);
  assert.deepEqual(barFrom({ place: 'moon', look: 'x', align: '', x: NaN, items: ['nope'], hidden: /** @type {any} */ (7) }), { ...first, items: [] });
  const kept = barFrom({ place: PLACE.free, x: 10, y: 20, width: 300, items: [todo, todo, plan], hidden: ['x'], shut: false });
  assert.deepEqual([kept.place, kept.x, kept.y, kept.width, kept.items, kept.hidden, kept.shut], [PLACE.free, 10, 20, 300, [todo, plan], ['x'], false]);
});

test('the first small bars leave what stands beside the chat there', () => {
  const at = sides([contents], [terminals, changes]);
  assert.deepEqual(smallBars(barFrom(null), at, true), [todo, notepad]);
  assert.equal(besideBars(barFrom(null), at), at);
});

test('with no room beside the chat its items are small bars too', () => {
  assert.deepEqual(smallBars(barFrom({ items: [todo] }), sides([contents], [terminals]), false), [todo, contents, terminals]);
});

test('an item made a small bar is not beside the chat in Agentic, and is where it was once taken off', () => {
  const at = sides([contents], [terminals]), bar = withItem(barFrom({ items: [todo] }), at, terminals);
  assert.deepEqual(bar.items, [todo, terminals]);
  assert.deepEqual(besideBars(bar, at).right, []);
  assert.deepEqual(besideBars(withoutItem(bar, at, terminals), at).right, [terminals]);
});

test('an item kept open goes to its side, or else to the right', () => {
  assert.equal(sideOf(keptOpen(sides([todo], []), todo), todo), PLACE.left);
  assert.equal(sideOf(keptOpen(NONE, todo), todo), PLACE.right);
});

test('small bars change places, but not past the ends', () => {
  const bar = barFrom({ items: [todo, notepad] });
  assert.deepEqual(withItemMoved(bar, NONE, notepad, -1)?.items, [notepad, todo]);
  assert.equal(withItemMoved(bar, NONE, notepad, 1), null);
  assert.equal(withItemMoved(bar, NONE, plan, 1), null);
});

test('a bar at a side is over the message box while there is no room, and a floating one is always open', () => {
  assert.equal(placeNow(barFrom({ place: PLACE.left }), false), PLACE.bottom);
  assert.equal(placeNow(barFrom({ place: PLACE.left }), true), PLACE.left);
  assert.equal(placeNow(barFrom({ place: PLACE.top }), false), PLACE.top);
  assert.ok(!isShut(placedAt(barFrom(null), { place: PLACE.free, x: 1, y: 2 })));
  assert.ok(isShut(placedAt(barFrom(null), { place: PLACE.left })));
});

test('a bar keeps its size where it is, and fits what it holds elsewhere', () => {
  const bar = barFrom({ place: PLACE.free, width: 300, height: 90, shut: false });
  assert.equal(placedAt(bar, { place: PLACE.free, x: 1, y: 2 }).width, 300);
  assert.equal(placedAt(bar, { place: PLACE.top }).width, undefined);
});

test('a dragged bar lands on the message box, at a side, over the chat, or where it is let go', () => {
  const area = { view: { left: 0, right: 1500, top: 40, bottom: 900 }, box: { left: 340, right: 1160, top: 730, bottom: 850 }, chat: { left: 340, right: 1160 }, left: { left: 110, right: 310, top: 90, bottom: 490 }, right: null, room: true };
  const at = (/** @type {number} */ x, /** @type {number} */ y, more = {}) => landingAt({ x, y }, { ...area, ...more });
  assert.deepEqual(at(700, 740), { place: PLACE.bottom });
  assert.deepEqual(at(200, 130), { place: PLACE.left, under: false });
  assert.deepEqual(at(200, 510), { place: PLACE.left, under: true });
  assert.deepEqual(at(200, 650), { place: PLACE.free });
  assert.deepEqual(at(20, 650), { place: PLACE.left, under: true });
  assert.deepEqual(at(1490, 300), { place: PLACE.right, under: false });
  assert.deepEqual(at(1300, 300), { place: PLACE.free });
  assert.deepEqual(at(700, 60), { place: PLACE.top });
  assert.deepEqual(at(700, 300), { place: PLACE.free });
  assert.deepEqual(at(20, 650, { room: false, left: null }), { place: PLACE.free });
});

test('a floating bar stays in its window', () => {
  const view = { width: 1000, height: 600 }, bar = { width: 200, height: 100 };
  assert.deepEqual(keptIn({ x: -50, y: 900 }, bar, view), { x: 6, y: 494 });
  assert.deepEqual(keptIn({ x: 300, y: 200 }, bar, view), { x: 300, y: 200 });
  assert.deepEqual(keptIn({ x: 300, y: 200 }, { width: 2000, height: 100 }, view), { x: 6, y: 200 });
});

test('the chat goes to the window’s edge, or to what stands beside it there, and in no room it stays', () => {
  const room = { width: 1500, chat: 820, left: true, right: false };
  assert.equal(shiftOf(ALIGN.center, room), 0);
  assert.equal(shiftOf(ALIGN.left, room), -110);
  assert.equal(shiftOf(ALIGN.right, room), 317);
  assert.ok(shiftOf(ALIGN.right, { ...room, width: 700 }) === 0);
});

test('the bar lists every workspace but those taken off, and always the one in front', () => {
  const bar = barFrom({ hidden: ['w', 'x'] });
  assert.deepEqual(listed(bar, state.workspaces, 'w').map((/** @type {any} */ one) => one.id), ['w']);
});

test('in Agentic a chat has the small bars, and the sidebar is away until the user has it back', () => {
  show(WORKSPACE_VIEW.agentic);
  assert.ok(isSidebarAway());
  assert.equal(globalThis.document.body.dataset.sidebar, 'away');
  assert.match(drawn('ag-smalls'), /data-ag-small="spaces"[\s\S]*shop &lt;1&gt;[\s\S]*data-ag-small="todo"/);
  toggleSidebar();
  assert.ok(!isSidebarAway() && state.sidebar.open);
  assert.equal(globalThis.document.body.dataset.sidebar, 'open');
  toggleSidebar();
  assert.ok(isSidebarAway() && state.sidebar.open, 'it goes away rather than to the rail');
});

test('Focus and Tiles have the sidebar and no bars, whatever is saved for Agentic', () => {
  setAgenticBar({ items: [contents], place: PLACE.left, shut: false });
  for (const view of [WORKSPACE_VIEW.focus, WORKSPACE_VIEW.tiles]) {
    made.length = 0;
    show(view);
    assert.ok(!isSidebarAway());
    assert.equal(drawn('ag-smalls'), '');
    assert.equal(drawn('ag-bar'), '');
    // An item that's a small bar in Agentic is still beside the chat in Focus.
    if (view === WORKSPACE_VIEW.focus) assert.match(drawn('data-beside-item="contents"'), /Fix the cart/);
  }
  show(WORKSPACE_VIEW.focus);
  toggleSidebar();
  assert.equal(globalThis.document.body.dataset.sidebar, 'rail');
});

test('Minimal has no sidebar to take away', () => {
  state.settings.interface = { ...state.settings.interface, layout: SETTING_VALUES.layout.minimal };
  show(WORKSPACE_VIEW.agentic);
  assert.ok(!isSidebarAway());
  assert.equal(row(addEntries(true), 'Sidebar'), undefined);
});

test('+ takes the workspaces’ bar off and puts it back, and items too', () => {
  show(WORKSPACE_VIEW.agentic);
  assert.equal(row(addEntries(true), 'Workspaces').checked, true);
  row(addEntries(true), 'Workspaces').action();
  assert.equal(row(addEntries(true), 'Workspaces').checked, false);
  assert.ok(agenticBar().gone);
  row(addEntries(true), 'Workspaces').action();
  assert.ok(!agenticBar().gone);
  row(addEntries(true), 'Schedules').action();
  assert.ok(agenticBar().items?.includes(schedules));
  row(addEntries(true), 'Schedules').action();
  assert.ok(!agenticBar().items?.includes(schedules));
});

test('with no room, taking off an item that stands beside the chat takes it off there in Agentic, and Focus keeps it', () => {
  show(WORKSPACE_VIEW.agentic, NARROW_ROOM);
  assert.ok(sideOf(chatSides(), contents));
  row(addEntries(false), 'Contents').action();
  assert.ok(sideOf(chatSides(), contents), 'Focus has it still');
  assert.ok(!smallBars(agenticBar(), chatSides(), false).includes(contents));
  assert.equal(sideOf(besideBars(agenticBar(), chatSides()), contents), null);
  row(addEntries(false), 'Contents').action();
  assert.ok(smallBars(agenticBar(), chatSides(), false).includes(contents));
});

test('the bar’s menu has its views and places; a side needs room', () => {
  const entries = lookEntries(false);
  assert.equal(row(entries, 'Left of the chat').disabled, true);
  row(lookEntries(true), 'Cards').action();
  row(lookEntries(true), 'Left of the chat').action();
  assert.deepEqual([agenticBar().look, agenticBar().place], [LOOK.cards, PLACE.left]);
  row(lookEntries(true), 'Remove').action();
  assert.ok(agenticBar().gone);
});

test('a small bar is kept open beside the chat, and a workspace is taken off the bar', () => {
  row(smallEntries(todo, true), 'Keep it open beside the chat').action();
  assert.equal(sideOf(chatSides(), todo), PLACE.right);
  assert.ok(!smallBars(agenticBar(), chatSides(), true).includes(todo));
  assert.equal(row(spacesEntries(), 'shop <1>').disabled, true);
  row(spacesEntries(), 'docs').action();
  assert.deepEqual(agenticBar().hidden, ['x']);
});

test('the terminals’ small bar opens all it counts, idle ones too, whatever the list beside the chat leaves out', () => {
  const lead = /** @type {any} */ (state.tabs.get('lead')), child = { ...lead, id: 'child', name: 'child', openedBy: 'lead' };
  const chat = /** @type {any} */ ({ tab: lead, ws, family: [lead, child] }), going = withForm(sides([], [terminals]), terminals, FORM.going);
  assert.match(shelfHtml([terminals], chat, ''), /<small>1<\/small>/);
  assert.equal(itemHtml(terminals, going, chat), '');
  assert.match(itemHtml(terminals, peekSides(going, terminals), chat), /child/);
  assert.equal(peekSides(going, todo), going);
});

test('a small bar docks in the chat’s title bar and comes back; one from beside the chat becomes a small bar there', () => {
  const at = sides([], [terminals]), bar = barFrom({ items: [todo, notepad] }), docked = withDocked(bar, at, terminals, true);
  assert.deepEqual([docked.items, docked.titled], [[todo, notepad, terminals], [terminals]]);
  assert.ok(isDocked(docked, terminals) && !isDocked(docked, todo));
  const back = withDocked(docked, at, terminals, false);
  assert.deepEqual([back.items, back.titled], [[todo, notepad, terminals], []]);
  assert.equal(withDocked(bar, at, terminals, false), bar, 'let go where it was, one that only stands there for lack of room stays so');
  assert.deepEqual(barFrom({ titled: [todo, 'nope', todo] }).titled, [todo]);
  assert.deepEqual(barFrom(null).titled, []);
});

test('a small bar moves among those where it is', () => {
  const bar = barFrom({ items: [todo, terminals, notepad], titled: [terminals] });
  assert.deepEqual(withItemMoved(bar, NONE, notepad, -1)?.items, [notepad, terminals, todo]);
  assert.equal(withItemMoved(bar, NONE, terminals, 1), null);
});

test('a dragged small bar lands in the title bar or over the message box, and nowhere else', () => {
  const area = { title: { left: 0, right: 1500, top: 10, bottom: 40 }, box: { left: 340, right: 1160, top: 730, bottom: 850 } };
  assert.equal(smallLandingAt({ x: 700, y: 20 }, area), DOCK.title);
  assert.equal(smallLandingAt({ x: 700, y: 760 }, area), DOCK.box);
  assert.equal(smallLandingAt({ x: 700, y: 300 }, area), null);
  assert.equal(smallLandingAt({ x: 0, y: 0 }, { ...area, title: null }), null);
});

test('a docked small bar is drawn in the title bar and not over the message box', () => {
  const header = element(), lead = /** @type {any} */ (state.tabs.get('lead'));
  lead.view.header = header;
  setAgenticBar({ items: [terminals, todo], titled: [terminals] });
  show(WORKSPACE_VIEW.agentic);
  assert.doesNotMatch(drawn('ag-smalls'), /data-ag-small="terminals"/);
  assert.match(drawn('ag-smalls'), /data-ag-small="todo"/);
  assert.match(drawn('data-ag-small="terminals"'), /data-ag-small="terminals"/);
  row(smallEntries(terminals, true), 'Move over the message box').action();
  assert.match(drawn('ag-smalls'), /data-ag-small="terminals"/);
  row(smallEntries(terminals, true), 'Move to the title bar').action();
  assert.ok(isDocked(agenticBar(), terminals));
});

test('Terminals kept open beside the chat still list the idle ones, and an item with nothing to say can’t be kept open', () => {
  setChatSides({ ...sides([terminals], [contents]), forms: { [terminals]: FORM.going } });
  setAgenticBar({ items: [terminals] });
  row(smallEntries(terminals, true), 'Keep it open beside the chat').action();
  assert.equal(sideOf(besideBars(agenticBar(), chatSides()), terminals), PLACE.left);
  assert.equal(formOf(chatSides(), terminals), FORM.all);
  assert.equal(formOf(keptOpen({ ...sides([contents], []), forms: { [contents]: FORM.marks } }, contents), contents), FORM.marks, 'how the prompts show there is the user’s');
  const keep = row(smallEntries(plan, true, false), 'Keep it open beside the chat');
  assert.deepEqual([keep.disabled, keep.title], [true, 'Nothing now']);
});

test('a chat covered or gone brings the sidebar back', () => {
  show(WORKSPACE_VIEW.agentic);
  assert.ok(isSidebarAway());
  state.activeId = 'x';
  emit(EVENTS.workspaces);
  emit(EVENTS.layerShown);
  assert.ok(!isSidebarAway());
});
