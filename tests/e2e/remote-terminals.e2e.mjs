// Termilly computers (#99): two apps on one machine, paired through the real flow (the other computer's code, its
// address), the way a laptop pairs with a desktop. A's pane shows B's terminal and types into it; B's size is kept,
// readable, in A's pane; closing the pane there leaves nothing watching. B's empty workspace here offers B's shells,
// agents and hosts, and each opens there and shows here. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/remotepc.js js/machines.js js/sidebar.js src/Termilly.App/Features/DeviceHandler.cs src/Termilly.App/SystemDeviceFacts.cs js/phone.js js/settings/phone.js src/Termilly.App/Features/RemotePcs.cs src/Termilly.App/Features/RemoteWatches.cs src/Termilly.App/Features/PcWire.cs src/Termilly.App/RemotePcs.cs src/Termilly.App/Phone/** src/Termilly.App/Features/Phone.cs js/emptyworkspace.js js/remoteopens.js js/newkinds.js src/Termilly.App/Features/ManageAnswers.cs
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

/** B's terminals: their ids and profiles. */
const terminalsThere = () => there.eval(async t => {
  const { state } = await t.import('store.js');
  return [...state.tabs.values()].filter(tab => !tab.virtual).map(tab => ({ id: tab.id, profile: tab.profile }));
});

/** B's empty workspace as shown here: its chips (B's places) by row heading, and the terminals open here from B. */
const emptyThereShown = () => here.eval(async t => {
  const { state } = await t.import('store.js');
  const el = t.$('.ws-layer.active .ew-page');
  const rows = {};
  for (const cap of el?.querySelectorAll('.ew-cap') ?? []) {
    rows[cap.textContent.trim()] = [...cap.nextElementSibling.querySelectorAll('[data-ew-place]')].map(c => c.dataset.ewPlace);
  }
  return {
    shown: !!el,
    rows,
    local: !!el?.querySelector('[data-ew-profile], [data-ew-make]'),
    panes: [...state.tabs.values()].filter(tab => tab.virtual?.kind === 'pc').map(tab => tab.virtual.pane),
  };
});

/** Waits until B's empty workspace here is as wanted, and gives it. @param {(s: any) => boolean} ok @param {string} what */
const untilThere = (ok, what) => until(async () => {
  const s = await emptyThereShown();
  return ok(s) ? s : null;
}, what);

/**
 * Shows B's workspace here as a user does, from its row's menu in the sidebar (Show here), with none of B's terminals
 * open here: its empty page.
 */
async function showEmptyThere() {
  await here.eval(async t => {
    const { state } = await t.import('store.js');
    const { closeTab } = await t.import('panes.js');
    for (const tab of [...state.tabs.values()].filter(x => x.virtual?.kind === 'pc')) closeTab(tab);
  });
  await untilThere(s => s.panes.length === 0, "none of B's terminals open here");
  await here.eval(async t => {
    const row = t.$('[data-pc-workspace]');
    row.dispatchEvent(new row.ownerDocument.defaultView.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
    await new Promise(r => setTimeout(r, 100));
    t.$$('.context-menu .menu-row').find(m => m.querySelector('.menu-label')?.textContent.trim() === 'Show here').click();
  });
}

step("B's workspace row shows it here: its empty page lists B's shells, agents and hosts, none of A's", async () => {
  // B allows opening terminals from elsewhere, and has an SSH host (to a port nothing listens on).
  const port = await freePort();
  await there.eval(async (t, port) => {
    const { updateSettings } = await t.import('preferences.js');
    const { GROUPS } = await t.import('store.js');
    const { IDENTITY } = await t.import('ssh.js');
    updateSettings(GROUPS.phone, { allowOpening: true });
    updateSettings(GROUPS.ssh, { connections: [{ id: 'e2e', name: 'e2e-host', host: '127.0.0.1', user: null, port, jump: null, identity: IDENTITY.agent, keyPath: null, secretRef: null, tags: [] }] });
  }, port);
  await showEmptyThere();
  const seen = await untilThere(s => s.shown && ['Terminals', 'Agents', 'Hosts'].every(c => s.rows[c]?.length > 0), "B's shells, agents and hosts listed");
  assert.equal(seen.local, false, "no chip of A's own");
  const theirs = await there.eval(async t => (await t.import('store.js')).state.profiles.map(p => p.id));
  for (const id of Object.values(seen.rows).flat()) assert.ok(theirs.includes(id), `${id} is one of B's`);
});

/** The workspaces of B's terminals, by id. */
const workspacesThere = () => there.eval(async t => {
  const { state } = await t.import('store.js');
  return Object.fromEntries([...state.tabs.values()].filter(tab => !tab.virtual).map(tab => [tab.id, tab.wsId]));
});

/**
 * Clicks one of B's chips here: B opens a terminal on it, in the workspace shown here, and A shows that one.
 * @param {string} row Terminals, Agents or Hosts
 */
async function opensThere(row) {
  await showEmptyThere();
  const seen = await untilThere(s => s.shown && s.rows[row]?.length > 0, `B's ${row} listed`);
  const place = seen.rows[row][0];
  const before = new Set((await terminalsThere()).map(x => x.id));
  await here.click(`.ws-layer.active .ew-page [data-ew-place="${place}"]`);
  const made = await until(async () => (await terminalsThere()).find(x => !before.has(x.id)), `B opened a terminal on ${place}`);
  assert.equal(made.profile, place);
  const shownWs = await here.eval(t => t.$('[data-pc-workspace]').dataset.pcWorkspace.split('/').slice(1).join('/'));
  assert.equal((await workspacesThere())[made.id], shownWs, 'in the workspace shown here');
  const shown = await untilThere(s => !s.shown && s.panes.includes(made.id), `A shows B's new terminal ${made.id}`);
  assert.deepEqual(shown.panes, [made.id], 'only that one');
}

step('a shell chip opens that shell on B, and A shows it', () => opensThere('Terminals'));
step('an agent chip opens that agent on B, and A shows it', () => opensThere('Agents'));
step('a host chip opens that host on B, and A shows it', () => opensThere('Hosts'));
