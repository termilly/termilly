// @ts-check
// Tests for the user's own sidebar groups in the app: what an agent's tools do, what a row shows and where its links lead
// (src/Termilly.Desktop/wwwroot/js/owngroupsagent.js, owngrouplinks.js, owngrouprows.js, owngroupclicks.js).
// Run with: node --test tests/js/owngroups.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

/** @type {any[]} */
let sent = [];
/** @type {(message: string) => void} */
let answer = () => {};
/** What the host finds behind each path. @type {Record<string, any>} */
let there = {};
/** @type {any} */ (globalThis.window).external = {
  receiveMessage: (/** @type {(message: string) => void} */ fn) => { answer = fn; },
  sendMessage: (/** @type {string} */ json) => {
    const m = JSON.parse(json);
    sent.push(m);
    if (m.type === 'changes:resolve') answer(JSON.stringify({ type: 'changes:resolved', requestId: m.requestId, path: null, line: null, error: null, folder: false, ...there[m.text] }));
  },
};

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, EVENTS } = await import(`${js}store.js`);
const { callApi } = await import(`${js}api.js`);
await import(`${js}owngroupsagent.js`);
await import(`${js}guidesatstart.js`);
const { ownGroups, addOwnGroup, changeOwnGroup, ownItem, moveOwnItem, deleteOwnGroup, typeOwnText } = await import(`${js}owngroups.js`);
const { groupsHtml, groupsMenuItems, headingMenuItems, onGroupClick } = await import(`${js}sidebargroups.js`);
const { openLink, findLink } = await import(`${js}owngrouplinks.js`);
const { OWN } = await import(`${js}owngrouprows.js`);
const { withPart } = await import(`${js}owngroupdialog.js`);

/** @type {any[]} */
let pages = [], chats = [];
on(EVENTS.openFilePage, (/** @type {any} */ file) => pages.push(file));
on(EVENTS.openChat, (/** @type {any} */ note) => chats.push(note));

/** @param {string} attribute @param {string} value @param {Record<string, string>} [around] */
const click = (attribute, value, around = {}) => {
  const values = /** @type {Record<string, string>} */ ({ [attribute]: value, ...around });
  const target = { closest: (/** @type {string} */ sel) => { const name = /\[([\w-]+)\]/.exec(sel)?.[1] ?? ''; return name in values ? { getAttribute: () => values[name] } : null; } };
  return onGroupClick(/** @type {any} */ ({ target, currentTarget: { querySelectorAll: () => [] } }));
};
const add = (/** @type {object} */ args) => callApi('group_add', { group: 'Mockups', from: 't1', ...args });

beforeEach(() => {
  [sent, pages, chats, there] = [[], [], [], {}];
  state.sidebar = { open: true };
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'site', cwd: 'D:/site', root: { kind: 'leaf', tabId: 't1' } }]);
  state.tabs = new Map([['t1', /** @type {any} */ ({ id: 't1', wsId: 'w1', name: 'Checkout', tags: [], profile: 'pwsh', cwd: 'D:/site', agent: { state: 'working', kind: 'claude', session: '11111111-2222-3333-4444-555555555555' } })]]);
  state.notepad = { open: false, pages: [{ id: 'p1', name: 'Notes', text: '' }], activeId: 'p1' };
  addOwnGroup({ name: 'Mockups', tell: 'when finished, add the page', asks: false });
});

test('an agent adds an item with links of every kind, and the row shows them', async () => {
  there = { 'out/page.md': { path: 'D:\\site\\out\\page.md' } };
  assert.deepEqual(await add({ title: 'Checkout\nin three', links: ['http://192.168.0.108:8790/mockups/checkout/', 'out/page.md', 'notepad: notes', 'terminal:this'] }), { group: 'Mockups', added: 'Checkout in three' });
  const [item] = ownGroups()[0].items;
  assert.deepEqual(item.links.map((/** @type {any} */ l) => [l.kind, l.to]), [['web', 'http://192.168.0.108:8790/mockups/checkout/'], ['file', 'D:\\site\\out\\page.md'], ['page', 'p1'], ['terminal', 't1']]);
  assert.equal(item.fresh, true);
  assert.match(groupsHtml(), /Checkout in three[^]*mockups\/checkout/);
  assert.doesNotMatch(groupsHtml(), /out\/page\.md/, 'closed, only its first link');
  click(OWN.fold, '', { [OWN.item]: item.id });
  assert.match(groupsHtml(), /out\/page\.md[^]*Notes[^]*Checkout/);
  assert.equal(ownItem(item.id)?.item.fresh, false, 'looked at');
});

test('a link that leads nowhere goes back with the reason, and nothing is added', async () => {
  await assert.rejects(add({ title: 'x', links: ['mockups/checkout'] }), /“mockups\/checkout” leads nowhere/);
  await assert.rejects(add({ title: ' ' }), /Give it a title/);
  await assert.rejects(add({ group: 'Ideas', title: 'x' }), /no group “Ideas”\. The user’s groups: Mockups/);
  assert.equal(ownGroups()[0].items.length, 0);
});

test('a path is the one in the agent’s folder, not a file it changed with the same ending', async () => {
  await assert.rejects(add({ links: ['README.md'] }));
  assert.deepEqual(sent.filter(m => m.type === 'changes:resolve').map(m => [m.id, m.cwd]), [['', 'D:/site']]);
});

test('two added at once are both kept', async () => {
  await Promise.all([add({ title: 'One', links: ['http://x/1'] }), add({ title: 'Two', links: ['http://x/2'] })]);
  assert.deepEqual(ownGroups()[0].items.map((/** @type {any} */ i) => i.title).sort(), ['One', 'Two']);
});

test('names that fit more than one terminal ask for the id', async () => {
  state.tabs.set('t2', /** @type {any} */ ({ ...state.tabs.get('t1'), id: 't2' }));
  const title = 'terminal:Checkout';
  await assert.rejects(findLink(title), /more than one/);
  assert.equal((await findLink('terminal:t2')).to, 't2');
});

test('a link opens where its kind does, and a program is only shown in its folder', () => {
  openLink({ kind: 'web', to: 'http://x/' });
  openLink({ kind: 'file', to: 'D:\\a\\notes.md' });
  openLink({ kind: 'file', to: 'D:\\a\\setup.exe' });
  openLink({ kind: 'folder', to: 'D:\\a' });
  assert.deepEqual(sent.map(m => [m.type, m.url ?? m.path]), [['open:url', 'http://x/'], ['notepad:open', 'D:\\a\\notes.md'], ['open:path', 'D:\\a\\setup.exe'], ['open:path', 'D:\\a']]);
  assert.equal(pages[0].path, 'D:\\a\\notes.md');
});

test('a closed terminal says so, and a click asks for its conversation again', async () => {
  await add({ title: 'Done', links: ['terminal:this'] });
  assert.doesNotMatch(groupsHtml(), /Closed/);
  state.tabs.delete('t1');
  assert.match(groupsHtml(), /own-link gone"[^]*Checkout[^]*Closed/);
  click(OWN.link, '0', { [OWN.item]: ownGroups()[0].items[0].id });
  assert.equal(chats[0].chat.agentSession, '11111111-2222-3333-4444-555555555555');
});

test('a deleted Notepad page is crossed out', async () => {
  await add({ links: ['notepad:p1'] });
  state.notepad.pages = [];
  assert.match(groupsHtml(), /own-link gone dead"[^]*Notes[^]*Deleted/);
});

test('names and texts are shown as text', async () => {
  addOwnGroup({ name: '<b>x', tell: '', asks: false });
  await add({ title: '<img src=x>' });
  assert.doesNotMatch(groupsHtml(), /<img|<b>x/);
});

test('the groups list says what goes in and when', () => {
  addOwnGroup({ name: 'Ideas', tell: 'one sentence', asks: true });
  assert.deepEqual(callApi('groups', {}).map((/** @type {any} */ g) => [g.name, g.when, g.instructions]), [['Mockups', 'on your own, as the instructions say', 'when finished, add the page'], ['Ideas', 'only when the user asks', 'one sentence']]);
});

test('an agent makes a group the user asked for, shown under the list; others add to it on their own only when it says so', async () => {
  assert.deepEqual(await callApi('group_create', { group: ' Ideas ', instructions: 'one sentence' }), { created: 'Ideas', when: 'only when the user asks' });
  await callApi('group_create', { group: 'Reports', instructions: 'the page', on_their_own: true });
  assert.deepEqual(ownGroups().map((/** @type {any} */ g) => [g.name, g.tell, g.asks]), [['Mockups', 'when finished, add the page', false], ['Ideas', 'one sentence', true], ['Reports', 'the page', false]]);
  assert.match(groupsHtml(), /Ideas[^]*Reports/);
  await add({ group: 'ideas', title: 'One' });
  assert.equal(ownGroups()[1].items.length, 1);
});

test('a group an agent makes has a name of its own, neither empty, too long nor taken', async () => {
  const make = (/** @type {object} */ args) => async () => callApi('group_create', args);
  await assert.rejects(make({ group: 'mockups' }), /a group with this name already/);
  await assert.rejects(make({}), /Give it a name/);
  await assert.rejects(make({ group: 'x'.repeat(41) }), /41 characters long; 40 is the most/);
  await assert.rejects(make({ group: 'Windows' }), /Termilly’s own/);
  assert.equal(ownGroups().length, 1);
});

test('a group not edited by hand has no + and no typing, and takes nothing moved in; agents still add, and items can go', async () => {
  const id = ownGroups()[0].id;
  await add({ title: 'One', text: 'about it' });
  const item = ownGroups()[0].items[0].id;
  click(OWN.fold, '', { [OWN.item]: item });
  click(OWN.add, id);
  assert.match(groupsHtml(), /data-own-add/);
  assert.match(groupsHtml(), /data-own-form/);
  assert.doesNotMatch(groupsHtml(), /readonly/);

  changeOwnGroup(id, { byHand: false });
  assert.doesNotMatch(groupsHtml(), /data-own-add|data-own-form/);
  assert.match(groupsHtml(), /<textarea[^>]* readonly/);
  typeOwnText(item, 'changed');
  assert.equal(ownItem(item)?.item.text, 'about it');
  const other = addOwnGroup({ name: 'Ideas', tell: '', asks: true });
  await add({ group: 'Ideas', title: 'Two' });
  moveOwnItem(ownGroups()[1].items[0].id, id);
  assert.equal(ownGroups().find((/** @type {any} */ g) => g.id === other).items.length, 1, 'not moved in');
  await add({ title: 'Three' });
  assert.equal(ownGroups()[0].items.length, 2);
  click(OWN.remove, '', { [OWN.item]: item });
  assert.equal(ownGroups()[0].items.length, 1);
  click(OWN.cancel, '');
});

test('an agent deletes a group of the user’s; one that holds items only when told they go too', async () => {
  const remove = (/** @type {object} */ args) => async () => callApi('group_delete', args);
  await add({ title: 'One' });
  await assert.rejects(remove({ group: 'Mockups' }), /“Mockups” holds 1 item, which would go with it/);
  assert.equal(ownGroups().length, 1);
  assert.deepEqual(await callApi('group_delete', { group: 'mockups', with_items: true }), { deleted: 'Mockups', items: 1 });
  assert.equal(ownGroups().length, 0);
  addOwnGroup({ name: 'Empty', tell: '', asks: true });
  assert.deepEqual(await callApi('group_delete', { group: 'Empty' }), { deleted: 'Empty', items: 0 });
});

test('Termilly’s own groups are never deleted by an agent', async () => {
  const before = JSON.stringify(state.sidebar);
  for (const group of ['Windows', 'recently closed agents']) await assert.rejects(async () => callApi('group_delete', { group, with_items: true }), /is one of Termilly’s own groups/);
  assert.equal(JSON.stringify(state.sidebar), before);
});

test('an agent starts with the groups, a task’s too; a worker and a team’s member don’t', async () => {
  const text = async (/** @type {object} */ more) => {
    Object.assign(/** @type {any} */ (state.tabs.get('t1')), { briefed: undefined, worker: undefined, team: undefined, ...more });
    return (await callApi('guides', { pane: 't1', session: 's' })).text;
  };
  assert.match(await text({ briefed: true }), /when finished, add the page/);
  assert.equal(await text({ briefed: true, worker: {} }), '');
  assert.equal(await text({ briefed: true, team: {} }), '');
  deleteOwnGroup(ownGroups()[0].id);
  assert.equal(await text({ briefed: true }), '', 'without groups nothing is added');
});

test('an item moves to another group and its text is kept as it’s typed', async () => {
  const to = addOwnGroup({ name: 'Ideas', tell: '', asks: true });
  await add({ title: 'One', text: 'a' });
  const { id } = ownGroups()[0].items[0];
  typeOwnText(id, 'ab');
  moveOwnItem(id, to);
  assert.deepEqual(ownGroups().map((/** @type {any} */ g) => g.items.length), [0, 1]);
  assert.equal(ownItem(id)?.item.text, 'ab');
});

test('an emptied text keeps its box, and its row a name', async () => {
  await add({ text: 'a' });
  const { id } = ownGroups()[0].items[0];
  click(OWN.fold, '', { [OWN.item]: id });
  typeOwnText(id, '');
  assert.match(groupsHtml(), /Untitled[^]*<textarea/);
});

test('a full group takes no moved item', async () => {
  const to = addOwnGroup({ name: 'Full', tell: '', asks: true });
  state.sidebar.own = ownGroups().map((/** @type {any} */ g) => (g.id === to ? { ...g, items: Array.from({ length: 300 }, (_, i) => ({ id: `f${i}`, title: 'x', text: '', at: 1, fresh: false, links: [] })) } : g));
  await add({ title: 'One' });
  moveOwnItem(ownGroups()[0].items[0].id, to);
  assert.deepEqual(ownGroups().map((/** @type {any} */ g) => g.items.length), [1, 300]);
});

test('the menus: an own group is ticked among the others, and its heading edits or deletes it', () => {
  const { id } = ownGroups()[0];
  assert.ok(groupsMenuItems().some((/** @type {any} */ i) => i.label === 'Mockups' && i.checked));
  assert.equal(groupsMenuItems().at(-1).label, 'New group');
  assert.deepEqual(headingMenuItems(id).slice(0, 3).map((/** @type {any} */ i) => i.label), ['Mockups', 'Edit group', 'Delete group']);
});

test('a part’s button adds a numbered line', () => {
  assert.equal(withPart('', 'title - x'), '1. title - x');
  assert.equal(withPart('when finished:\n1. title - x\n', 'file - y'), 'when finished:\n1. title - x\n2. file - y');
});
