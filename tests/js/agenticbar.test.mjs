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
const { ICONS } = await import(`${js}ui.js`);
const { state, emit, EVENTS } = await import(`${js}store.js`);
const { SETTING_VALUES, AGENT_KIND, AGENT_STATE, COMPACT_KIND } = await import(`${js}constants.js`);
const { barFrom, besideBars, smallBars, withItem, withoutItem, withItemMoved, keptOpen, placeNow, placedAt, keptIn, landingAt, shiftOf, listed, peekSides, withDock, dockOf, smallLandingAt, DOCK, PLACE, LOOK, ALIGN } = await import(`${js}agenticbarrules.js`);
const { agenticBar, setAgenticBar } = await import(`${js}agenticbarstate.js`);
const { isSidebarAway } = await import(`${js}agenticaway.js`);
const { toggleSidebar } = await import(`${js}sidebarform.js`);
const { addEntries, lookEntries, smallEntries, spacesEntries } = await import(`${js}agenticbarmenu.js`);
const { chatSides, setChatSides } = await import(`${js}focussidelayout.js`);
const { SIDE_ITEM, FORM, sideOf, formOf, withForm } = await import(`${js}focussiderules.js`);
const { setWorkspaceView, setFront } = await import(`${js}panes.js`);
const { WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
const { shelfHtml, dockHtml, floatHtml, spacesHtml, spacesAt, peekWidth } = await import(`${js}agenticbarhtml.js`);
const { itemHtml } = await import(`${js}focussideitems.js`);
await import(`${js}focuschat.js`);
await import(`${js}viewswitch.js`);

const { activity, terminals, changes, todo, notepad, timeline, plan, schedules } = SIDE_ITEM;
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
  const at = sides([activity], [changes]);
  assert.deepEqual(smallBars(barFrom(null), at, true), [todo, notepad]);
  assert.equal(besideBars(barFrom(null), at), at);
});

test('with no room beside the chat its items are small bars too', () => {
  assert.deepEqual(smallBars(barFrom({ items: [todo] }), sides([activity], [changes]), false), [todo, activity, changes]);
});

test('an item made a small bar is not beside the chat in Agentic, and is where it was once taken off', () => {
  const at = sides([plan], [activity]), bar = withItem(barFrom({ items: [todo] }), at, activity);
  assert.deepEqual(bar.items, [todo, activity]);
  assert.deepEqual(besideBars(bar, at).right, []);
  assert.deepEqual(besideBars(withoutItem(bar, at, activity), at).right, [activity]);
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

test('a bar at a side is over the message box while there is no room, and is as open as it was wherever it goes', () => {
  assert.equal(placeNow(barFrom({ place: PLACE.left }), false), PLACE.bottom);
  assert.equal(placeNow(barFrom({ place: PLACE.left }), true), PLACE.left);
  assert.equal(placeNow(barFrom({ place: PLACE.top }), false), PLACE.top);
  for (const place of [PLACE.free, PLACE.left]) {
    assert.ok(placedAt(barFrom(null), { place, x: 1, y: 2 }).shut);
    assert.ok(!placedAt(barFrom({ shut: false }), { place, x: 1, y: 2 }).shut);
  }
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
  /** @type {any} */ (state.tabs.get('lead')).chatSides = sides([activity], []);
  setAgenticBar({ items: [activity], place: PLACE.left, shut: false });
  for (const view of [WORKSPACE_VIEW.focus, WORKSPACE_VIEW.tiles]) {
    made.length = 0;
    show(view);
    assert.ok(!isSidebarAway());
    assert.equal(drawn('ag-smalls'), '');
    assert.equal(drawn('ag-bar'), '');
    // An item that's a small bar in Agentic is still beside the chat in Focus.
    if (view === WORKSPACE_VIEW.focus) assert.match(drawn('data-beside-item="activity"'), /Fix the cart/);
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
  assert.ok(sideOf(chatSides(), activity));
  row(addEntries(false), 'Activity').action();
  assert.ok(sideOf(chatSides(), activity), 'Focus has it still');
  assert.ok(!smallBars(agenticBar(), chatSides(), false).includes(activity));
  assert.equal(sideOf(besideBars(agenticBar(), chatSides()), activity), null);
  row(addEntries(false), 'Activity').action();
  assert.ok(smallBars(agenticBar(), chatSides(), false).includes(activity));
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

test('Activity’s small bar opens all it counts, idle ones too, whatever the list beside the chat leaves out', () => {
  const lead = /** @type {any} */ (state.tabs.get('lead')), child = { ...lead, id: 'child', name: 'child', openedBy: 'lead' };
  const chat = /** @type {any} */ ({ tab: lead, ws, family: [lead, child] }), going = { ...withForm(sides([], [activity]), terminals, FORM.going), off: { [activity]: [timeline] } };
  assert.match(shelfHtml([activity], chat, ''), /<small>1<\/small>/);
  assert.equal(itemHtml(activity, going, chat), '');
  assert.match(itemHtml(activity, peekSides(going, activity), chat), /child/);
  assert.equal(peekSides(going, todo), going);
});

test('a small bar docks in the chat’s title bar and comes back; one from beside the chat becomes a small bar there', () => {
  const at = sides([], [activity]), bar = barFrom({ items: [todo, notepad] }), docked = withDock(bar, at, activity, DOCK.title);
  assert.deepEqual([docked.items, docked.titled], [[todo, notepad, activity], [activity]]);
  assert.deepEqual([dockOf(docked, activity), dockOf(docked, todo)], [DOCK.title, DOCK.box]);
  const back = withDock(docked, at, activity, DOCK.box);
  assert.deepEqual([back.items, back.titled], [[todo, notepad, activity], []]);
  assert.equal(withDock(bar, at, activity, DOCK.box), bar, 'let go where it was, one that only stands there for lack of room stays so');
  assert.deepEqual(barFrom({ titled: [todo, 'nope', todo] }).titled, [todo]);
  assert.deepEqual(barFrom(null).titled, []);
});

test('My prompts can be a small bar too, which counts them', () => {
  const chat = /** @type {any} */ ({ tab: state.tabs.get('lead'), ws, family: [], prompts: [{}, {}, {}] });
  assert.match(dockHtml(['prompts'], chat), /data-ag-small="prompts" title="My prompts"[^>]*><svg[\s\S]*<small>3<\/small>/);
  assert.doesNotMatch(dockHtml(['prompts'], { ...chat, prompts: [] }), /<small>/);
});

test('a small bar moves among those where it is', () => {
  const bar = barFrom({ items: [todo, activity, notepad], titled: [activity] });
  assert.deepEqual(withItemMoved(bar, NONE, notepad, -1)?.items, [notepad, activity, todo]);
  assert.equal(withItemMoved(bar, NONE, activity, 1), null);
});

test('a dragged small bar lands in the title bar, over the message box, or floats where it is let go', () => {
  const area = { title: { left: 0, right: 1500, top: 10, bottom: 40 }, box: { left: 340, right: 1160, top: 730, bottom: 850 } };
  assert.equal(smallLandingAt({ x: 700, y: 20 }, area), DOCK.title);
  assert.equal(smallLandingAt({ x: 700, y: 760 }, area), DOCK.box);
  assert.equal(smallLandingAt({ x: 700, y: 300 }, area), DOCK.free);
  assert.equal(smallLandingAt({ x: 0, y: 0 }, { ...area, title: null }), DOCK.free);
});

test('a docked small bar is drawn in the title bar and not over the message box', () => {
  const header = element(), lead = /** @type {any} */ (state.tabs.get('lead'));
  lead.view.header = header;
  setAgenticBar({ items: [activity, todo], titled: [activity] });
  show(WORKSPACE_VIEW.agentic);
  assert.doesNotMatch(drawn('ag-smalls'), /data-ag-small="activity"/);
  assert.match(drawn('ag-smalls'), /data-ag-small="todo"/);
  assert.match(drawn('data-ag-small="activity"'), /data-ag-small="activity"/);
  row(smallEntries(activity, true), 'Move over the message box').action();
  assert.match(drawn('ag-smalls'), /data-ag-small="activity"/);
  row(smallEntries(activity, true), 'Move to the title bar').action();
  assert.equal(dockOf(agenticBar(), activity), DOCK.title);
});

test('a small bar floats at its spot, moves there, and goes back into place', () => {
  const bar = barFrom({ items: [todo, notepad], titled: [todo] }), floating = withDock(bar, NONE, todo, DOCK.free, { x: 30, y: 40 });
  assert.deepEqual([floating.titled, floating.spots, dockOf(floating, todo)], [[], { [todo]: { x: 30, y: 40 } }, DOCK.free]);
  assert.deepEqual(withDock(floating, NONE, todo, DOCK.free, { x: 5, y: 6 }).spots, { [todo]: { x: 5, y: 6 } });
  assert.equal(withItemMoved(floating, NONE, todo, 1), null);
  assert.deepEqual(withDock(floating, NONE, todo, DOCK.title).spots, {});
  assert.deepEqual(withDock(floating, NONE, todo, DOCK.box).spots, {});
  assert.deepEqual(barFrom({ spots: /** @type {any} */ ({ [todo]: { x: 1, y: 2 }, [plan]: { x: 'a' }, [notepad]: null, nope: { x: 1, y: 1 } }) }).spots, { [todo]: { x: 1, y: 2 } });
  const lead = /** @type {any} */ (state.tabs.get('lead'));
  assert.match(floatHtml([todo], /** @type {any} */ ({ tab: lead, ws, family: [lead] }), floating.spots), /style="left:30px;top:40px;/);
});

test('a floating small bar is drawn over the chat and not over the message box, and its menu takes it back', () => {
  setAgenticBar({ items: [todo, notepad], spots: { [todo]: { x: 30, y: 40 } } });
  show(WORKSPACE_VIEW.agentic);
  assert.doesNotMatch(drawn('ag-smalls'), /data-ag-small="todo"/);
  assert.match(drawn('left:30px'), /data-ag-small="todo"/);
  row(smallEntries(todo, true), 'Move over the message box').action();
  assert.match(drawn('ag-smalls'), /data-ag-small="todo"/);
});

test('the workspaces’ small bar floats as a small bar', () => {
  assert.match(spacesAt(placedAt(barFrom(null), { place: PLACE.free, x: 7, y: 8 }), ws, PLACE.free), /ag-small-spaces" style="left:7px;top:8px;/);
});

test('a row is sized across only, out of its small bar too, and the other views as before', () => {
  const row = barFrom({ look: LOOK.row, width: 300, height: 90, shut: false }), list = { ...row, look: LOOK.list };
  const edges = (/** @type {string} */ html) => [...html.matchAll(/data-ag-size="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(edges(spacesHtml(row, PLACE.bottom)), ['wide']);
  assert.deepEqual(edges(spacesHtml(row, PLACE.bottom, true)), ['wide']);
  assert.deepEqual(edges(spacesHtml(row, PLACE.left)), []);
  assert.match(spacesHtml(row, PLACE.bottom), /style="width:300px"/);
  assert.deepEqual(edges(spacesHtml(list, PLACE.bottom)), ['low', 'wide', 'corner']);
  assert.deepEqual(edges(spacesHtml(list, PLACE.bottom, true)), []);
  assert.match(spacesHtml(list, PLACE.bottom), /height:90px;width:300px/);
  assert.deepEqual([peekWidth(row), peekWidth(list)], ['300px', '']);
});

test('the bar has the window’s own Minimize while it stays open, wherever it is, and Restore out of its small bar', () => {
  const bar = barFrom({ shut: false });
  for (const place of [PLACE.top, PLACE.bottom]) assert.ok(spacesHtml(bar, place).includes(ICONS.minimize) && !spacesHtml(bar, place).includes(ICONS.restore));
  assert.ok(spacesHtml(bar, PLACE.bottom, true).includes(ICONS.restore) && !spacesHtml(bar, PLACE.bottom, true).includes(ICONS.minimize));
});

test('the bar’s menu says Auto compact while it is open', () => {
  setAgenticBar({ shut: false });
  row(lookEntries(true), 'Auto compact').action();
  assert.ok(agenticBar().shut);
  row(lookEntries(true), 'Keep it open').action();
  assert.ok(!agenticBar().shut);
});

test('Activity kept open beside the chat still list the idle ones, and an item with nothing to say can’t be kept open', () => {
  setChatSides({ ...sides([activity], [plan]), forms: { [terminals]: FORM.going } });
  setAgenticBar({ items: [activity] });
  row(smallEntries(activity, true), 'Keep it open beside the chat').action();
  assert.equal(sideOf(besideBars(agenticBar(), chatSides()), activity), PLACE.left);
  assert.equal(formOf(chatSides(), terminals), FORM.all);
  assert.equal(formOf(keptOpen({ ...sides([activity], []), forms: { [timeline]: FORM.marks } }, activity), timeline), FORM.marks, 'how the prompts show there is the user’s');
  const keep = row(smallEntries(plan, true, false), 'Keep it open beside the chat');
  assert.deepEqual([keep.disabled, keep.title], [true, 'Nothing now']);
});

test('Git, To do and a Notepad page over the chat leave the sidebar away; a page over them and Focus have it as before', () => {
  const over = (/** @type {string} */ kind) => { Object.assign(ws, { tools: [{ kind }], toolFront: kind }); emit(EVENTS.layerShown); };
  show(WORKSPACE_VIEW.agentic);
  over('git');
  assert.ok(isSidebarAway());
  setFront({ focus() {}, leave() {} });
  emit(EVENTS.settingsPage);
  assert.ok(!isSidebarAway());
  setFront(null);
  emit(EVENTS.settingsPage);
  assert.ok(isSidebarAway());
  for (const kind of ['todo', 'notepad', 'git']) {
    show(WORKSPACE_VIEW.agentic);
    over(kind);
    assert.ok(isSidebarAway(), kind);
    show(WORKSPACE_VIEW.focus);
    assert.ok(!isSidebarAway(), kind);
  }
});

test('a chat covered or gone brings the sidebar back', () => {
  show(WORKSPACE_VIEW.agentic);
  assert.ok(isSidebarAway());
  state.activeId = 'x';
  emit(EVENTS.workspaces);
  emit(EVENTS.layerShown);
  assert.ok(!isSidebarAway());
});
