// Termilly computers (#99): two apps on one machine, paired through the real flow (the other computer's code, its
// address), the way a laptop pairs with a desktop. A's pane shows B's terminal and types into it; B's size is kept,
// readable, in A's pane; closing the pane there leaves nothing watching. B's second workspace, shown here from its row
// (sidebar or Minimal's dock), offers B's shells, agents and hosts, each opened in that workspace
// there, and nothing once it's closed there. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/phonemanage.js js/workspacelist.js js/dock.js js/remotepc.js js/machines.js js/sidebar.js src/Termilly.App/Features/DeviceHandler.cs src/Termilly.App/SystemDeviceFacts.cs js/phone.js js/settings/phone.js src/Termilly.App/Features/RemotePcs.cs src/Termilly.App/Features/RemoteWatches.cs src/Termilly.App/Features/PcWire.cs src/Termilly.App/RemotePcs.cs src/Termilly.App/Phone/** src/Termilly.App/Features/Phone.cs js/emptyworkspace.js js/remoteopens.js js/remotelost.js js/newkinds.js src/Termilly.App/Features/ManageAnswers.cs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** The computer that has the terminal (B), and the one that shows it (A). */
let there, here;
let failed = false;
/** What B's terminal is asked to print, typed in A's pane. */
const MARK = 'typed-from-the-other-computer';
/** What B's terminal prints while A can't reach it. */
const WHILE_AWAY = 'printed-while-away';
/** Long enough for B to be tried again (every 10 seconds). */
const RECONNECT_MS = 40000;
/** B's terminal size, unlike any pane's here. */
const THEIR_SIZE = Object.freeze({ cols: 97, rows: 23 });

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

before(async () => {
  // B listens on loopback only (its phone server uses the network's address otherwise): the test stays off the network.
  there = await startApp({ name: 'remote-there', env: { TERMILLY_PHONE_BIND: '127.0.0.1' } });
  here = await startApp({ name: 'remote-here' });
  await there.waitFor('.xterm');
  await here.waitFor('.xterm');
});

after(async () => {
  await here?.stop({ failed });
  await there?.stop({ failed });
});

/** @param {string} name @param {() => Promise<void>} body */
const step = (name, body) => test(name, async () => {
  try { await body(); } catch (e) { failed = true; throw e; }
});

/** B turns on its phone server (remote access, typing allowed) and gives the code Pair a computer shows. */
async function codeThere(port) {
  return there.eval(async (t, port) => {
    const { updateSettings } = await t.import('preferences.js');
    const { GROUPS } = await t.import('store.js');
    const { send, onHost } = await t.import('host.js');
    const { PAGE, HOST } = await t.import('protocol.js');
    updateSettings(GROUPS.phone, { enabled: true, port, allowTyping: true });
    await new Promise(r => setTimeout(r, 1500)); // the server starts
    return new Promise(resolve => { onHost(HOST.phonePairing, m => resolve(m.code)); send(PAGE.phonePair, {}); });
  }, port);
}

step('A pairs with B by its address and code, and lists its terminals', async () => {
  const port = await freePort();
  const code = await codeThere(port);
  assert.match(String(code), /\S/, 'B offers a code');
  const answer = await here.eval(async (t, address, code) => {
    const { request } = await t.import('host.js');
    const { PAGE } = await t.import('protocol.js');
    return request(PAGE.pcAdd, { address, code });
  }, `127.0.0.1:${port}`, code);
  assert.equal(answer?.error ?? null, null, `paired (${JSON.stringify(answer)})`);
  await until(() => here.eval(t => !!t.$('[data-pc-terminal]')), "B's terminal listed under Termilly computers");
});

step('with B paired, the sidebar lists by computer: This PC first, then B, shown as the kind B says it is', async () => {
  const names = await here.eval(t => [...t.$$('#ws-list .mc-row .mc-name')].map(el => el.textContent));
  assert.equal(names.length, 2, `two computers listed (${names.join(', ')})`);
  assert.equal(names[0], 'This PC');
  const theirs = await there.eval(async t => (await t.import('machines.js')).thisKind());
  await until(() => here.eval(async (t, kind) => {
    const { state } = await t.import('store.js');
    return Object.values(state.machines.seen).includes(kind);
  }, theirs), `B shown as what it says it is (${theirs})`);
  assert.equal(await here.eval(t => t.reachable('#ws-list [data-pc-terminal]')), true, "B's terminal can be reached in the list");
});

step("A's pane shows B's terminal, and what's typed there runs there", async () => {
  await here.click('[data-pc-terminal]');
  await until(() => here.eval(async t => {
    const { state } = await t.import('store.js');
    return [...state.tabs.values()].some(tab => tab.virtual?.kind === 'pc' && tab.view?.term);
  }), "B's terminal open in a pane here");
  const screenOf = app => app.eval(async (t, remote) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(tab => (remote ? tab.virtual?.kind === 'pc' : !tab.virtual) && tab.view?.term);
    const buffer = tab.view.term.buffer.active;
    return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true) ?? '').join('\n');
  }, app === here);
  // Typed once B's screen shows here (its watch is up), as a user would.
  await until(async () => (await screenOf(here)).trim().length > 0, "B's screen shown here");
  await here.eval(async (t, mark) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(tab => tab.virtual?.kind === 'pc');
    for (const key of `echo ${mark}\r`) tab.view.term.input(key, true);
  }, MARK);
  await until(async () => (await screenOf(there)).includes(MARK), 'B ran it in its own terminal');
  await until(async () => (await screenOf(here)).split(MARK).length > 2, "A shows B's command and its output");
});

/** An app's terminal size: the remote one in A, B's own in B. @param {any} app @param {boolean} remote */
const sizeOf = (app, remote) => app.eval(async (t, remote) => {
  const { state } = await t.import('store.js');
  const term = [...state.tabs.values()].find(tab => (remote ? tab.virtual?.kind === 'pc' : !tab.virtual) && tab.view?.term).view.term;
  return { cols: term.cols, rows: term.rows };
}, remote);

/** Who B says has its terminal open. */
const viewersThere = () => there.eval(async t => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].find(tab => !tab.virtual && tab.view?.term).viewers ?? [];
});

step("B's size is kept in A's pane, readable, and A's pane can be scrolled to all of it", async () => {
  // B's terminal at a size of its own, unlike A's pane: Keep remote size draws it in A at B's size.
  await there.eval(async (t, size) => {
    const { state } = await t.import('store.js');
    [...state.tabs.values()].find(tab => !tab.virtual && tab.view?.term).view.term.resize(size.cols, size.rows);
  }, THEIR_SIZE);
  await until(async () => {
    const shown = await sizeOf(here, true);
    return shown.cols === THEIR_SIZE.cols && shown.rows === THEIR_SIZE.rows;
  }, "A's pane at B's size");
  const own = await here.eval(async t => {
    const { state } = await t.import('store.js');
    return [...state.tabs.values()].find(tab => !tab.virtual && tab.view?.term).view.term.cols;
  });
  assert.notEqual((await sizeOf(here, true)).cols, own, "not A's own size");
  const font = await here.eval(async t => {
    const { state } = await t.import('store.js');
    return [...state.tabs.values()].find(tab => tab.virtual?.kind === 'pc').view.term.options.fontSize;
  });
  assert.ok(font >= 9, `a readable font, not ${font}px`);
  assert.equal(await here.eval(t => t.reachable('.pane-body .xterm')), true);
});

/** B's remote access, turned off or on as in its Settings. @param {boolean} enabled */
const remoteAccessThere = enabled => there.eval(async (t, enabled) => {
  const { updateSettings } = await t.import('preferences.js');
  const { GROUPS } = await t.import('store.js');
  updateSettings(GROUPS.phone, { enabled });
}, enabled);

step("a pane here that lost B connects again by itself once B is back, with what B's terminal shows by then", async () => {
  await remoteAccessThere(false);
  await until(() => here.eval(t => /Lost the connection/.test(t.$('.pc-lost')?.textContent ?? '')), 'the pane says it lost B');
  await there.eval(async (t, mark) => {
    const { state } = await t.import('store.js');
    const tab = [...state.tabs.values()].find(tab => !tab.virtual && tab.view?.term);
    for (const key of `echo ${mark}\r`) tab.view.term.input(key, true);
  }, WHILE_AWAY);
  await remoteAccessThere(true);
  await until(() => here.eval(async (t, mark) => {
    const { state } = await t.import('store.js');
    const buffer = [...state.tabs.values()].find(tab => tab.virtual?.kind === 'pc').view.term.buffer.active;
    const text = Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true) ?? '').join('\n');
    return !t.$('.pc-lost') && text.includes(mark);
  }, WHILE_AWAY), 'the pane shows what B printed meanwhile', RECONNECT_MS);
});

step("closing the pane here ends its watch there, and leaves B's terminal running", async () => {
  await until(async () => (await viewersThere()).length > 0, 'B knows A has it open');
  await here.eval(async t => {
    const { state } = await t.import('store.js');
    const { closeTab } = await t.import('panes.js');
    closeTab([...state.tabs.values()].find(tab => tab.virtual?.kind === 'pc'));
  });
  await until(() => here.eval(async t => {
    const { state } = await t.import('store.js');
    return ![...state.tabs.values()].some(tab => tab.virtual?.kind === 'pc');
  }), 'the pane closed here');
  await until(async () => (await viewersThere()).length === 0, 'B knows nobody has it open now');
  assert.equal(await there.eval(async t => {
    const { state } = await t.import('store.js');
    return [...state.tabs.values()].filter(tab => tab.view?.term && !tab.exited).length;
  }), 1, "B's terminal still runs");
});

/** B's second workspace: no terminal in it, not the one in front there, and a folder of its own. */
let second = { id: '', folder: '' };

/**
 * What A shows now: the page in front (its title, the line under it and its chips by row heading, B's places), and
 * B's terminals open here, those in the space in front and all of them.
 */
const shownHere = () => here.eval(async t => {
  const { state, wsById } = await t.import('store.js');
  const el = t.$('.ws-layer.active .ew-page');
  const rows = {};
  for (const cap of el?.querySelectorAll('.ew-cap') ?? []) {
    rows[cap.textContent.trim()] = [...cap.nextElementSibling.querySelectorAll('[data-ew-place]')].map(c => c.dataset.ewPlace);
  }
  const panes = [...state.tabs.values()].filter(tab => tab.virtual?.kind === 'pc');
  return {
    shown: !!el,
    title: el?.querySelector('.ew-title')?.textContent.trim() ?? null,
    sub: el?.querySelector('.ew-sub')?.textContent.trim() ?? null,
    remoteWs: wsById(state.activeId)?.remoteWs ?? null,
    rows,
    local: !!el?.querySelector('[data-ew-profile], [data-ew-make]'),
    front: panes.filter(tab => tab.wsId === state.activeId).map(tab => tab.virtual.pane),
    panes: panes.map(tab => tab.virtual.pane),
  };
});

/** Waits until what A shows is as wanted, and gives it. @param {(s: any) => boolean} ok @param {string} what */
const untilHere = (ok, what) => until(async () => {
  const s = await shownHere();
  return ok(s) ? s : null;
}, what);

/** Picks the row with that label in the menu open now. @param {string} label */
const pickRow = label => here.eval(async (t, label) => {
  await new Promise(r => setTimeout(r, 150));
  const row = t.$$('.context-menu .menu-row').findLast(m => m.querySelector('.menu-label')?.textContent.trim() === label);
  if (!row) throw new Error(`no ${label} in ${t.$$('.context-menu .menu-label').map(m => m.textContent).join(', ')}`);
  row.click();
}, label);

/** Shows B's second workspace here from its row's menu in the sidebar: Show here. */
async function showSecondFromSidebar() {
  await here.eval(async (t, ws) => {
    const row = t.$$('[data-pc-workspace]').find(r => r.dataset.pcWorkspace.endsWith(`/${ws}`));
    row.dispatchEvent(new row.ownerDocument.defaultView.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
  }, second.id);
  await pickRow('Show here');
}

/** Closes the panes here of B's second workspace's terminals, so its page shows again. */
const closeSecondHere = () => here.eval(async (t, ws) => {
  const { state } = await t.import('store.js');
  const { closeTab } = await t.import('panes.js');
    for (const tab of [...state.tabs.values()].filter(x => x.virtual?.kind === 'pc' && state.remoteSpaces.find(w => w.id === x.wsId)?.remoteWs === ws)) closeTab(tab);
}, second.id);

/** A's pane of B's first terminal: open, in front, as clicking its row in the sidebar does. */
async function firstPaneOpen() {
  await here.click('[data-pc-terminal]');
  return (await untilHere(s => s.front.length === 1, "B's first terminal open here")).front[0];
}

step("B's second workspace, shown here from its row while a terminal of B's first stays open, offers B's shells, agents and hosts there", async () => {
  // B allows opening terminals from elsewhere, has an SSH host (to a port nothing listens on), and a second workspace.
  const port = await freePort();
  second = await there.eval(async (t, port, folder) => {
    const { updateSettings } = await t.import('preferences.js');
    const { GROUPS } = await t.import('store.js');
    const { IDENTITY } = await t.import('ssh.js');
    const { createWorkspace, START_WITH } = await t.import('workspaces.js');
    updateSettings(GROUPS.phone, { allowOpening: true });
    updateSettings(GROUPS.ssh, { connections: [{ id: 'e2e', name: 'e2e-host', host: '127.0.0.1', user: null, port, jump: null, identity: IDENTITY.agent, keyPath: null, secretRef: null, tags: [] }] });
    const ws = createWorkspace({ name: 'Second', cwd: folder, startWith: START_WITH.empty, stay: true });
    return { id: ws.id, folder };
  }, port, there.dataDir);
  await until(() => here.eval((t, ws) => t.$$('[data-pc-workspace]').some(r => r.dataset.pcWorkspace.endsWith(`/${ws}`)), second.id), "B's second workspace listed here");
  const first = await firstPaneOpen();
  await showSecondFromSidebar();
  const seen = await untilHere(s => s.shown && s.remoteWs === second.id && ['Terminals', 'Agents', 'Hosts'].every(c => s.rows[c]?.length > 0), "B's second workspace's page, with B's shells, agents and hosts");
  assert.equal(seen.title, 'Second');
  assert.ok(seen.sub?.includes(second.folder), `its folder there (${seen.sub})`);
  assert.deepEqual(seen.front, [], 'none of the first workspace\'s panes here');
  assert.deepEqual(seen.panes, [first], 'the first workspace\'s pane stays open');
  assert.equal(seen.local, false, "no chip of A's own");
  const theirs = await there.eval(async t => (await t.import('store.js')).state.profiles.map(p => p.id));
  for (const id of Object.values(seen.rows).flat()) assert.ok(theirs.includes(id), `${id} is one of B's`);
});

/** B's terminals: their ids, profiles and workspaces. */
const terminalsThere = () => there.eval(async t => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].filter(tab => !tab.virtual).map(tab => ({ id: tab.id, profile: tab.profile, ws: tab.wsId }));
});

/**
 * Clicks one of B's chips on its second workspace's page here: B opens a terminal on it in that workspace, and A shows
 * that one in that workspace's space, the first workspace's pane still open.
 * @param {string} row Terminals, Agents or Hosts
 */
async function opensThere(row) {
  const kept = await untilHere(s => s.panes.length > 0, "the first workspace's pane open here");
  await closeSecondHere();
  await showSecondFromSidebar();
  const seen = await untilHere(s => s.shown && s.remoteWs === second.id && s.rows[row]?.length > 0, `B's ${row} listed on its second workspace's page`);
  const place = seen.rows[row][0];
  const before = new Set((await terminalsThere()).map(x => x.id));
  await here.click(`.ws-layer.active .ew-page [data-ew-place="${place}"]`);
  const made = await until(async () => (await terminalsThere()).find(x => !before.has(x.id)), `B opened a terminal on ${place}`);
  assert.equal(made.profile, place);
  assert.equal(made.ws, second.id, 'in the workspace shown here, not the one in front there');
  const shown = await untilHere(s => !s.shown && s.front.includes(made.id), `A shows B's new terminal ${made.id}`);
  assert.deepEqual(shown.front, [made.id], 'only that one, in that workspace\'s space');
  assert.ok(shown.panes.includes(kept.panes[0]), 'the first workspace\'s pane still open');
}

step('a shell chip opens that shell in that workspace on B, and A shows it', () => opensThere('Terminals'));
step('an agent chip opens that agent in that workspace on B, and A shows it', () => opensThere('Agents'));
step('a host chip opens that host in that workspace on B, and A shows it', () => opensThere('Hosts'));

step("with the sidebar hidden (Minimal), the dock's workspace list shows B's second workspace here", async () => {
  const name = await here.eval(t => t.$$('#ws-list .mc-row .mc-name')[1].textContent);
  await closeSecondHere();
  await here.eval(async t => {
    const { state, GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.interface, { layout: 'minimal' });
    (await t.import('panes.js')).switchWorkspace(state.workspaces[0].id);
  });
  try {
    await here.eval(async t => (await t.import('dock.js')).showWorkspaceList(t.$('.ws-layer.active'), 'below'));
    await pickRow(name);
    await pickRow('Second');
    await pickRow('Show here');
    const seen = await untilHere(s => s.shown && s.remoteWs === second.id && s.rows.Terminals?.length > 0, "B's second workspace's page, from the dock");
    assert.equal(seen.title, 'Second');
  } finally {
    await here.eval(async t => {
      const { updateSettings } = await t.import('preferences.js');
      const { GROUPS } = await t.import('store.js');
      updateSettings(GROUPS.interface, { layout: 'normal' });
    });
  }
});

step("B's workspace closed there while its page is open here: its chips go, and a launch already on its way opens nothing", async () => {
  await closeSecondHere();
  await showSecondFromSidebar();
  const seen = await untilHere(s => s.shown && s.remoteWs === second.id && s.rows.Terminals?.length > 0, "B's second workspace's page");
  const place = seen.rows.Terminals[0];
  await there.eval(async (t, ws) => {
    const { wsById } = await t.import('store.js');
    (await t.import('workspaces.js')).closeWorkspace(wsById(ws));
  }, second.id);
  // Its own terminals close with it.
  const before = (await until(async () => {
    const left = await terminalsThere();
    return left.some(x => x.ws === second.id) ? null : left;
  }, "B's workspace closed with its terminals")).length;
  // A click that left before A heard of it: B says the workspace is gone, and opens nothing in the one in front there.
  const answer = await here.eval(async (t, ws, profile) => {
    const { request } = await t.import('host.js');
    const { PAGE } = await t.import('protocol.js');
    const pc = t.$('[data-pc-terminal]').dataset.pcTerminal;
    return request(PAGE.pcManage, { id: pc, args: { action: 'open', profile, ws } });
  }, second.id, place);
  assert.equal(answer?.error, 'That workspace is gone.');
  const gone = await untilHere(s => s.shown && Object.keys(s.rows).length === 0, 'the page offers nothing once B says the workspace is gone');
  assert.equal(gone.title, 'Second');
  assert.match(await here.eval(t => t.$('.ws-layer.active .ew-page .ew-why')?.textContent ?? ''), /closed/);
  assert.equal((await terminalsThere()).length, before, 'B opened nothing');
});
