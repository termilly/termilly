// Tests for the groups under the sidebar's list against the app's state (src/Termilly.Desktop/wwwroot/js/sidebargroups.js):
// what they list, and what their menu does.
// Run with: node --test tests/js/sidebargroups.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { closeMenus, menuShape, rightClick } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
let hear = (/** @type {string} */ _text) => {};
globalThis.window.external.receiveMessage = /** @type {any} */ ((/** @type {typeof hear} */ fn) => { hear = fn; });
const { state, agentChanged } = await import(`${js}/store.js`);
const { AGENT_STATE } = await import(`${js}/constants.js`);
const { HOST } = await import(`${js}/protocol.js`);
const { groupsHtml, groupsMenuItems, headingMenuItems, onGroupClick, onGroupMenu, scheduleMenuItems, moveGroup } = await import(`${js}/sidebargroups.js`);
const { newSchedule } = await import(`${js}/schedulerules.js`);
const { GROUP } = await import(`${js}/sidebargrouprules.js`);

const leaf = (/** @type {string} */ tabId) => ({ kind: 'leaf', tabId });
/** @param {string} id @param {object} more */
function terminal(id, more = {}) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], profile: 'pwsh', ...more });
  state.tabs.set(id, tab);
  return tab;
}
/** @param {string} id @param {string} agentState */
function agent(id, agentState) {
  const tab = terminal(id);
  tab.agent = { state: agentState, at: Date.now(), kind: 'claude', source: 'hooks' };
  agentChanged(tab);
  return tab;
}
const laptop = (/** @type {object[]} */ terminals) => hear(JSON.stringify({ type: HOST.pcList, items: [{ id: 'pc1', name: 'laptop', address: '10.0.0.2', online: true, error: null,
  state: JSON.stringify({ workspaces: [{ id: 'l1', name: 'app', color: '#fff' }], terminals }) }] }));
const labels = (/** @type {any[]} */ items) => items.filter(i => typeof i === 'object' && !i.heading).map(i => `${i.label}:${i.hint ?? ''}:${i.checked}`);

beforeEach(() => {
  state.tabs = new Map();
  state.sidebar = { open: true };
  laptop([]);
  const asks = agent('asks', AGENT_STATE.needsInput), works = agent('works', AGENT_STATE.working), shell = terminal('shell');
  state.workspaces = /** @type {any} */ ([{ id: 'w1', name: 'acme-api', color: '#fff', cwd: 'W:/acme', root: { kind: 'split', dir: 'row', ratio: 0.5, a: leaf(asks.id), b: { kind: 'split', dir: 'row', ratio: 0.5, a: leaf(works.id), b: leaf(shell.id) } } }]);
});

test('Working, Done, Agents and Shells each list this PC\'s terminals and the paired computers\' of that state or kind', () => {
  laptop([{ id: 'p0', ws: 'l1', title: 'build', activity: 'percent', icon: 'codex' }, { id: 'p1', ws: 'l1', title: 'logs', activity: null, icon: 'bash' }]);
  agent('finished', AGENT_STATE.done).agent.unread = true;
  state.workspaces[0].root = /** @type {any} */ ({ kind: 'split', dir: 'row', ratio: 0.5, a: state.workspaces[0].root, b: leaf('finished') });
  const listed = (/** @type {string} */ id) => {
    state.sidebar.groups = { shown: [id], folded: [], hideEmpty: true, order: [] };
    return [...groupsHtml().matchAll(/<span class="name">([^<]+)</g)].map(m => m[1]);
  };
  assert.deepEqual(listed(GROUP.working), ['works', 'build'], 'a spinner and a progress ring both work');
  assert.deepEqual(listed(GROUP.done), ['finished']);
  assert.deepEqual(listed(GROUP.agents), ['asks', 'works', 'finished', 'build']);
  assert.deepEqual(listed(GROUP.shells), ['shell', 'logs']);
  assert.match(groupsHtml(), /data-group-tab="shell"[^]*data-pc-terminal="pc1" data-pane="p1"/, 'a click goes to the terminal');
});

test('Waiting for you, Agents and Shells list every terminal, however many', () => {
  laptop(Array.from({ length: 9 }, (_, i) => ({ id: `n${i}`, ws: 'l1', title: `ask ${i}`, activity: 'needs' })));
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: true, order: [] };
  assert.equal((groupsHtml().match(/sg-row/g) ?? []).length, 10);
  laptop(Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, ws: 'l1', title: `sh ${i}`, icon: 'bash' })));
  state.sidebar.groups = { shown: [GROUP.shells], folded: [], hideEmpty: true, order: [] };
  assert.equal((groupsHtml().match(/sg-row/g) ?? []).length, 10);
});

test('Waiting for you lists the terminals that need you, with their workspace; an empty group is left out', () => {
  state.sidebar.groups = { shown: [GROUP.waiting, GROUP.ports], folded: [], hideEmpty: true };
  const html = groupsHtml();
  assert.match(html, /data-group-fold="waiting" aria-expanded="true" draggable="true">.*<span>Waiting for you<\/span><i>1<\/i>/);
  assert.match(html, /class="tab-row sg-row" data-group-tab="asks">.*<span class="name">asks<\/span><span class="sg-what">acme-api<\/span>/);
  assert.doesNotMatch(html, /Open ports/);
  state.sidebar.groups.hideEmpty = false;
  assert.match(groupsHtml(), /<span>Open ports<\/span><i>0<\/i>/);
});

test('a folded group is its heading alone, and a click on the heading folds and opens it', () => {
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: true };
  const click = { target: { closest: (/** @type {string} */ sel) => (sel === '[data-group-fold]' ? { getAttribute: () => GROUP.waiting } : null) } };
  assert.equal(onGroupClick(/** @type {any} */ (click)), true);
  assert.deepEqual(state.sidebar.groups?.folded, [GROUP.waiting]);
  assert.doesNotMatch(groupsHtml(), /sg-row/);
  assert.match(groupsHtml(), /aria-expanded="false"/);
  onGroupClick(/** @type {any} */ (click));
  assert.deepEqual(state.sidebar.groups?.folded, []);
  assert.equal(onGroupClick(/** @type {any} */ ({ target: { closest: () => null } })), false, 'a click elsewhere is not a group\'s');
});

test('the groups menu ticks what shows, counts each group, and its ticks change what shows', () => {
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: true };
  assert.deepEqual(labels(groupsMenuItems()), ['Waiting for you:1:true', 'Working:1:false', 'Done:0:false', 'Agents:2:false', 'Shells:1:false', 'Windows:0:false', 'Coming up:0:false', 'Team runs:0:false', 'Pull requests:0:false', 'Open ports:0:false', 'Not committed:0:false', 'Recently closed Agents:0:false', 'Fold all::false', 'Group all by workspace::false', 'Hide when empty::true', 'New group::undefined']);
  const pick = (/** @type {string} */ label) => /** @type {any} */ (groupsMenuItems().find(i => typeof i === 'object' && i.label === label)).action();
  pick('Open ports');
  assert.deepEqual(state.sidebar.groups?.shown, [GROUP.waiting, GROUP.ports]);
  pick('Fold all');
  assert.deepEqual(state.sidebar.groups?.folded, [GROUP.waiting, GROUP.ports]);
  pick('Hide when empty');
  assert.equal(state.sidebar.groups?.hideEmpty, false);
});

test('Recently closed Agents lists only agents that can be resumed, as many as Settings says, then Show all opens search on all of them', async () => {
  const { isPaletteOpen, closePalette } = await import(`${js}/palette.js`);
  const closed = (/** @type {number} */ i, /** @type {object} */ more) => ({ id: `c${i}`, name: `task ${i}`, profile: 'pwsh', closedAt: 1000 - i, ...more });
  const entries = [...Array.from({ length: 7 }, (_, i) => closed(i, { agentKind: 'claude', agentSession: `session-${i}` })), closed(7, {}),
    closed(8, { agentKind: 'claude' })]; // an agent with no conversation kept: nothing to resume
  entries[6] = closed(6, { agentSession: '0123abcd-0000-4000-8000-000000000000' }); // closed before entries named their agent
  state.sidebar.groups = { shown: [GROUP.closed], folded: [], hideEmpty: false };
  /** @type {any} */ (state.settings.interface).recentlyClosedRows = 5;
  groupsHtml(); // asks the host for the list
  hear(JSON.stringify({ type: HOST.history, entries }));
  const html = groupsHtml();
  assert.match(html, /<span>Recently closed Agents<\/span><i>7<\/i>/, 'neither the plain shell nor the agent with nothing to resume is counted');
  assert.equal((html.match(/data-group-closed="/g) ?? []).length, 5);
  assert.doesNotMatch(html, /data-group-closed="c7"/);
  assert.match(html, /data-group-closed-all><span class="name">Show all 7<\/span>/);
  /** @type {any} */ (state.settings.interface).recentlyClosedRows = 10;
  assert.equal((groupsHtml().match(/data-group-closed="/g) ?? []).length, 7);
  assert.doesNotMatch(groupsHtml(), /Show all/, 'none when every one is listed');
  const click = { target: { closest: (/** @type {string} */ sel) => (sel === '[data-group-closed-all]' ? {} : null) } };
  assert.equal(onGroupClick(/** @type {any} */ (click)), true);
  assert.equal(isPaletteOpen(), true);
  const listed = globalThis.document.getElementById('pal-results')?.innerHTML ?? '';
  assert.match(listed, /<span class="res-count">7<\/span>/, 'search lists every closed agent, no shells');
  assert.match(globalThis.document.getElementById('pal-filters')?.innerHTML ?? '', /<span class="fview">Recently closed Agents<\/span>/);
  closePalette();
});

test('a heading dropped before another moves its group there, under the list and in the menu, and is saved', () => {
  state.sidebar.groups = { shown: [GROUP.waiting, GROUP.ports], folded: [], hideEmpty: false };
  moveGroup(GROUP.ports, GROUP.waiting);
  assert.deepEqual([...groupsHtml().matchAll(/data-group="(\w+)"/g)].map(m => m[1]), [GROUP.ports, GROUP.waiting]);
  assert.deepEqual(groupsMenuItems().slice(1, 3).map(i => /** @type {any} */ (i).label), ['Open ports', 'Waiting for you']);
  assert.equal(state.sidebar.groups?.order?.[0], GROUP.ports);
});

test('a Coming up row\'s menu runs its schedule now', () => {
  assert.deepEqual(scheduleMenuItems('s1').map(i => typeof i === 'object' && i.label), ['Run now']);
  const on = (/** @type {string | null} */ id) => ({ clientX: 0, clientY: 0, currentTarget: {}, target: { hasAttribute: () => false, closest: (/** @type {string} */ sel) => (id && sel === '[data-group-schedule]' ? { getAttribute: () => id } : null) } });
  assert.equal(onGroupMenu(/** @type {any} */ (on('s1'))), true);
  assert.equal(onGroupMenu(/** @type {any} */ (on(null))), false, 'a right-click elsewhere is not a Coming up row\'s');
});

test('a right-click on a group\'s heading opens its own Group by workspace, then the groups button\'s menu', () => {
  closeMenus();
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: true, order: [] };
  const heading = { '[data-group-fold]': { getAttribute: () => GROUP.waiting } };
  assert.equal(onGroupMenu(/** @type {any} */ (rightClick(heading))), true);
  assert.deepEqual(menuShape().slice(0, 2), ['Group by workspace', '-']);
  assert.deepEqual(menuShape().slice(2), groupsMenuItems().filter(i => typeof i !== 'object' || !i.heading).map(i => (typeof i === 'object' ? `${i.checked ? '*' : ''}${i.label}` : '-')));
  assert.deepEqual(state.sidebar.groups?.folded, [], 'it does not fold the group');
  /** @type {any} */ (headingMenuItems(GROUP.waiting)[1]).action();
  assert.deepEqual(state.sidebar.groups?.byWorkspace, [GROUP.waiting]);
  assert.equal(/** @type {any} */ (headingMenuItems(GROUP.waiting)[1]).checked, true);
  closeMenus();
});

/** A group's text by workspace: its headings in brackets, each row's name and what it says after it. @param {string} id */
function byWorkspace(id) {
  state.sidebar.groups = { shown: [id], folded: [], hideEmpty: true, order: [], byWorkspace: [id] };
  return [...groupsHtml().matchAll(/data-group-workspace[^>]*>([^<]*)<|<span class="name">([^<]*)<\/span><span class="sg-what">([^<]*)</g)]
    .map(([, head, name, what]) => (head === undefined ? name + (what && ` / ${what}`) : `[${head}]`));
}

test('by workspace, a group\'s rows stand under their workspace\'s name and no longer say it', () => {
  terminal('other', { wsId: 'w2' });
  state.workspaces.push(/** @type {any} */ ({ id: 'w2', name: 'site <2>', color: '#fff', cwd: 'W:/site', root: leaf('other') }));
  laptop([{ id: 'p1', ws: 'l1', title: 'logs', activity: null, icon: 'bash' }]);
  assert.deepEqual(byWorkspace(GROUP.shells), ['[acme-api]', 'shell', '[site &lt;2&gt;]', 'other', '[laptop · app]', 'logs']);
  assert.deepEqual(byWorkspace(GROUP.agents), ['[acme-api]', 'asks', 'works']);
});

/** What Agents lists: a row's name, with > for one under the agent that started it, and its workspace when it says it. */
const nestedAgents = (/** @type {string[]} */ by = []) => {
  state.sidebar.groups = { shown: [GROUP.agents], folded: [], hideEmpty: true, order: [], byWorkspace: by };
  return [...groupsHtml().matchAll(/class="tab-row sg-row( worker-row)?"[^>]*>[^]*?<span class="name">([^<]*)<\/span><span class="sg-what">([^<]*)</g)]
    .map(([, child, name, what]) => `${child ? '> ' : ''}${name}${what && ` / ${what}`}`);
};
/** The workspace with these terminals too. @param {string[]} ids */
const withLeaves = ids => ids.forEach(id => { state.workspaces[0].root = /** @type {any} */ ({ kind: 'split', dir: 'row', ratio: 0.5, a: state.workspaces[0].root, b: leaf(id) }); });

test('Agents lists what an agent started under it, as its workspace does, by workspace too', () => {
  agent('copy', AGENT_STATE.done).startedFrom = { parent: 'asks' };
  terminal('dev').openedBy = 'asks';
  agent('deep', AGENT_STATE.done).openedBy = 'dev';
  withLeaves(['copy', 'dev', 'deep']);
  assert.deepEqual(nestedAgents(), ['asks / acme-api', '> copy', '> deep', 'works / acme-api'], 'through a shell between them too');
  assert.deepEqual(nestedAgents([GROUP.agents]), ['asks', '> copy', '> deep', 'works']);
  assert.match(groupsHtml(), /<span>Agents<\/span><i class="works">4<\/i>/, 'the heading counts them all');
});

test('the number of Agents is marked while one of them works, here or on a paired computer, folded too; no other group\'s is', () => {
  const heading = (/** @type {string[]} */ folded = []) => {
    state.sidebar.groups = { shown: [GROUP.working, GROUP.agents], folded, hideEmpty: true, order: [] };
    return groupsHtml();
  };
  assert.match(heading(), /<span>Agents<\/span><i class="works">2<\/i>/);
  assert.match(heading([GROUP.agents]), /<span>Agents<\/span><i class="works">2<\/i>/);
  assert.match(heading(), /<span>Working<\/span><i>1<\/i>/);
  agent('works', AGENT_STATE.done);
  assert.match(heading(), /<span>Agents<\/span><i>2<\/i>/, 'one that asks or is done does not work');
  laptop([{ id: 'p0', ws: 'l1', title: 'make', activity: 'spin', icon: 'bash' }]);
  assert.match(heading(), /<span>Agents<\/span><i>2<\/i>/, 'a shell is no agent');
  laptop([{ id: 'p0', ws: 'l1', title: 'build', activity: 'percent', icon: 'codex' }]);
  assert.match(heading(), /<span>Agents<\/span><i class="works">3<\/i>/);
});

test('an agent whose starter is in another workspace, or is a shell, stands on its own in Agents', () => {
  agent('moved', AGENT_STATE.done).openedBy = 'asks';
  state.tabs.get('moved').wsId = 'w2';
  state.workspaces.push(/** @type {any} */ ({ id: 'w2', name: 'site', color: '#fff', cwd: null, root: leaf('moved') }));
  /** @type {any} */ (state.tabs.get('works')).openedBy = 'shell';
  assert.deepEqual(nestedAgents(), ['asks / acme-api', 'works / acme-api', 'moved / site']);
});

test('in Focus, what an agent in a window of its own started stands on its own in Agents, as in the workspace', () => {
  agent('copy', AGENT_STATE.done).startedFrom = { parent: 'asks' };
  withLeaves(['copy']);
  /** @type {any} */ (state.tabs.get('asks')).detached = true;
  assert.deepEqual(nestedAgents(), ['asks / acme-api', '> copy', 'works / acme-api'], 'in Tiles it stays under it');
  /** @type {any} */ (state.workspaces[0]).view = 'focus';
  assert.deepEqual(nestedAgents(), ['asks / acme-api', 'works / acme-api', 'copy / acme-api']);
});

test('the arrow on an agent\'s row in Agents says how many are folded away, and the other groups list no families', () => {
  agent('copy', AGENT_STATE.done).startedFrom = { parent: 'asks' };
  withLeaves(['copy']);
  nestedAgents();
  assert.match(groupsHtml(), /data-group-tab="asks"[^]*?data-worker-fold="asks" role="button" aria-expanded="true"/);
  /** @type {any} */ (state.tabs.get('asks')).workersFolded = true;
  assert.deepEqual(nestedAgents(), ['asks / acme-api', 'works / acme-api']);
  assert.match(groupsHtml(), /data-worker-fold="asks" role="button" aria-expanded="false"[^>]*><span>1<\/span>/);
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: true, order: [] };
  assert.doesNotMatch(groupsHtml(), /worker-/);
});

test('Not committed by workspace names the branch, as its workspace is over it', () => {
  hear(JSON.stringify({ type: HOST.gitStatus, states: [{ folder: 'W:/acme', state: { root: 'W:/acme', branch: 'main', changed: 2 } }] }));
  assert.deepEqual(byWorkspace(GROUP.changes), ['[acme-api]', 'main']);
});

test('Recently closed Agents by workspace: the rows Settings lists, under the workspace\'s name now, or the one it had when it is gone', () => {
  /** @type {any} */ (state.settings.interface).recentlyClosedRows = 5;
  const closed = (/** @type {string} */ id, /** @type {number} */ closedAt, /** @type {object} */ more) => ({ id, name: id, profile: 'pwsh', closedAt, agentKind: 'claude', agentSession: `session-${id}`, ...more });
  hear(JSON.stringify({ type: HOST.history, entries: [closed('a', 9, { wsId: 'w1', wsName: 'old name' }), closed('b', 8, { wsId: 'x1', wsName: 'gone' }), closed('c', 7, { wsId: 'x2', wsName: 'gone' }),
    closed('d', 6, { wsId: 'x3', wsName: 'acme-api' }), closed('e', 5, {}), closed('f', 4, { wsId: 'w1' })] }));
  assert.deepEqual(byWorkspace(GROUP.closed), ['e', '[acme-api]', 'a', 'd', '[gone]', 'b', 'c']);
  assert.match(groupsHtml(), /Show all 6/);
});

test('Coming up by workspace: the one a schedule opens in, else the one with its folder; others come first', () => {
  const later = { on: true, nextAt: Date.now() + 1000 };
  state.schedules.list = /** @type {any} */ ([{ ...newSchedule(), ...later, id: 's1', name: 'nightly', where: 'new', wsId: 'w1' },
    { ...newSchedule(), ...later, id: 's2', name: 'tests', cwd: 'W:/acme' }, { ...newSchedule(), ...later, id: 's3', name: 'backup' }]);
  const listed = byWorkspace(GROUP.coming);
  state.schedules.list = [];
  assert.deepEqual(listed, ['backup', '[acme-api]', 'nightly', 'tests']);
});

test('Coming up by workspace: a folder inside a workspace\'s is the closest one\'s, a terminal\'s is where the free one is, and a closed one\'s is where it opens', () => {
  const at = { on: true, nextAt: Date.now() + 1000, where: 'terminal' };
  Object.assign(terminal('busy', { tags: ['build'] }), { running: { command: 'x' } });
  terminal('free', { wsId: 'w2', tags: ['build'] });
  state.workspaces.push(/** @type {any} */ ({ id: 'w2', name: 'scripts', color: '#fff', cwd: 'W:/acme/scripts', root: leaf('free') }));
  state.schedules.list = /** @type {any} */ ([{ ...newSchedule(), ...at, id: 's1', name: 'tagged', terminal: '#build' },
    { ...newSchedule(), ...at, id: 's2', name: 'closed', terminal: 'gone', wsId: 'w1' },
    { ...newSchedule(), ...at, id: 's3', name: 'inside', where: 'hidden', cwd: 'W:/acme/scripts/nightly' }]);
  const listed = byWorkspace(GROUP.coming);
  state.schedules.list = [];
  assert.deepEqual(listed, ['[scripts]', 'tagged', 'inside', '[acme-api]', 'closed']);
});

test('a right-click on a workspace\'s name in a group is its heading\'s', () => {
  closeMenus();
  const name = { '[data-group-workspace]': {}, '[data-group]': { getAttribute: () => GROUP.shells } };
  assert.equal(onGroupMenu(/** @type {any} */ (rightClick(name))), true);
  assert.equal(menuShape()[0], '*Group by workspace'.slice(state.sidebar.groups?.byWorkspace?.includes(GROUP.shells) ? 0 : 1));
  closeMenus();
});

test('a right-click on the empty space of the list, or between two groups, opens the groups button\'s menu', () => {
  const none = { closest: () => null, hasAttribute: () => false };
  const list = { ...none }, part = { ...none, parentElement: list };
  const space = { closest: (/** @type {string} */ sel) => (sel === '[data-group]' ? space : null), getAttribute: () => GROUP.shells, hasAttribute: (/** @type {string} */ name) => name === 'data-group', parentElement: part };
  const row = { ...none, parentElement: part };
  for (const target of [list, part, space]) {
    closeMenus();
    assert.equal(onGroupMenu(/** @type {any} */ ({ clientX: 0, clientY: 0, target, currentTarget: list })), true);
    assert.deepEqual(menuShape(), groupsMenuItems().filter(i => typeof i !== 'object' || !i.heading).map(i => (typeof i === 'object' ? `${i.checked ? '*' : ''}${i.label}` : '-')));
  }
  closeMenus();
  assert.equal(onGroupMenu(/** @type {any} */ ({ clientX: 0, clientY: 0, target: row, currentTarget: list })), false, 'a workspace has its own menu');
});

test('the groups come one after another; without a group there is nothing', () => {
  state.sidebar.groups = { shown: [GROUP.agents, GROUP.shells], folded: [], hideEmpty: true, order: [] };
  assert.match(groupsHtml(), /^<div class="sg-group" data-group="agents">[^]*data-group="shells"/);
  state.sidebar.groups = { shown: [], folded: [], hideEmpty: true, order: [] };
  assert.equal(groupsHtml(), '');
});

test('a filter saved by an older version is not kept', async () => {
  const { restore } = await import(`${js}/store.js`);
  restore({ sidebar: { open: true, filter: { show: 'needs', kind: 'any' } } });
  assert.equal('filter' in state.sidebar, false);
});

test('the icons of Recently closed Agents are grey, and no other group\'s', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../../src/Termilly.Desktop/wwwroot/css/sidebargroups.css', import.meta.url), 'utf8');
  const grey = [...css.matchAll(/^(.+) \{[^}]*grayscale\(1\)/gm)].map(m => m[1]);
  assert.deepEqual(grey, [':is(.sg-row, .closed-step)[data-group-closed] > .badge']);
});

test('a group\'s heading stays at the top while its rows go by, on the sidebar\'s own colour', async () => {
  const css = (await readFile(new URL(`${js}/../css/sidebargroups.css`, import.meta.url), 'utf8')).replace(/\r/g, '');
  const rule = css.match(/^:root:not\(\[data-see-through\], \[data-backdrop\]\) \.sg-top \{([^}]*)\}/m)?.[1] ?? '';
  for (const part of ['position: sticky', 'top: 0', 'z-index: 1', 'background: var(--surface)']) assert.ok(rule.includes(part), part);
  state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: false };
  assert.match(groupsHtml(), /<div class="sg-top"><button class="sg-head/);
});

test('folding a group from its heading at the top scrolls back by the rows that went under it, so the heading stays where it was clicked', () => {
  const foldAt = (/** @type {number} */ firstRowTop) => {
    state.sidebar.groups = { shown: [GROUP.waiting], folded: [], hideEmpty: false };
    const section = { scrollTop: 200 };
    const top = { getBoundingClientRect: () => ({ bottom: 326 }), nextElementSibling: { getBoundingClientRect: () => ({ top: firstRowTop }) } };
    /** @type {Record<string, any>} */
    const near = { '[data-group-fold]': { getAttribute: () => GROUP.waiting }, '.sg-top': top, '.side-groups': section };
    onGroupClick(/** @type {any} */ ({ target: { closest: (/** @type {string} */ sel) => near[sel] ?? null } }));
    return section.scrollTop;
  };
  assert.equal(foldAt(226), 100, 'its rows had gone 100px under it');
  assert.equal(foldAt(326), 200, 'a heading in its own place leaves the scroll as it was');
});
