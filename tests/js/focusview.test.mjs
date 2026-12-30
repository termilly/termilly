// @ts-check
// Tests for Focus (js/focuslayer.js, js/focusviewrules.js, js/panes.js setWorkspaceView): one terminal at a time, what it
// started under its row in the sidebar, and Tiles as it was after it.
// Run with: node --test tests/js/focusview.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { made } from './domstub.mjs';

/** @returns {any} */
const anything = () => new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === Symbol.iterator ? [][Symbol.iterator] : key === 'then' ? undefined : anything()), apply: () => anything(), construct: () => anything(), set: () => true });
for (const name of ['Terminal', 'FitAddon', 'ImageAddon', 'SearchAddon', 'SerializeAddon', 'Unicode11Addon', 'UnicodeGraphemesAddon', 'WebLinksAddon', 'WebglAddon', 'ClipboardAddon']) /** @type {any} */ (globalThis)[name] ??= anything();

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, isInView, on, EVENTS } = await import(`${js}store.js`);
const { startedFamilies, familyOf, shownInFocus, backFrom } = await import(`${js}focusviewrules.js`);
const { WORKSPACE_VIEW, isFocusView } = await import(`${js}workspaceview.js`);
const { setWorkspaceView, focusTab, setAsideTab, goBackTo, noteOutput, newTab, setFront, takeAway } = await import(`${js}panes.js`);
const { render } = await import(`${js}sidebar.js`);
const { AGENT_STATE, AGENT_KIND } = await import(`${js}constants.js`);

const WS = 'w1';
/** What waits for the current step to end has run. */
const settled = () => new Promise(resolve => setImmediate(resolve));

/** The sidebar's list drawn now, as markup (js/patchdom.js reads it into a template). */
function listed() {
  render();
  return made.findLast(el => el.tag === 'template' && el.innerHTML.includes('ws-item'))?.innerHTML ?? '';
}

/** The rows drawn now, those under another with a mark. */
const rows = () => [...listed().matchAll(/<button class="tab-row([^"]*)" data-tab="([^"]+)"/g)].map(([, looks, id]) => (looks.includes('worker-row') ? `> ${id}` : id));
const focusedRows = () => [...listed().matchAll(/<button class="tab-row[^"]* focused[^"]*" data-tab="([^"]+)"/g)].map(([, id]) => id);

/** A stand-in pane, its terminal open. */
const view = () => ({
  el: globalThis.document.createElement('div'), body: globalThis.document.createElement('div'),
  term: { focus() {}, scrollToBottom() {}, buffer: { active: { viewportY: 0, baseY: 0, cursorY: 0 } } },
});
/** @param {string} id @param {object} [more] */
function terminal(id, more = {}) {
  const tab = /** @type {any} */ ({ id, wsId: WS, name: id, tags: [], profile: 'pwsh', view: view(), ...more });
  state.tabs.set(id, tab);
  return tab;
}
const leaf = (/** @type {string} */ tabId) => ({ kind: 'leaf', tabId });
const split = (/** @type {any} */ a, /** @type {any} */ b) => ({ kind: 'split', dir: 'row', ratio: 0.5, a, b });

/** A terminal opened in the workspace, after those there. @param {string} id @param {object} more */
function inLayout(id, more) {
  terminal(id, more);
  ws.root = split(ws.root, leaf(id));
}

/** @type {any} */ let ws;
/** @type {any} */ let lead;
/** @type {any} */ let worker;
/** @type {any} */ let other;

beforeEach(() => {
  state.tabs.clear();
  lead = terminal('lead');
  worker = terminal('worker', { worker: { parent: 'lead', state: 'working' }, setAside: 1 });
  other = terminal('other');
  ws = { id: WS, name: 'one', color: '#58a6ff', cwd: null, focusId: 'lead', root: split(split(leaf('lead'), leaf('worker')), leaf('other')) };
  state.workspaces = [ws];
  state.activeId = WS;
});

test('a family is the terminal nobody started with all that came from it, workers and opened ones', () => {
  const opened = terminal('opened', { openedBy: 'worker' });
  const tabs = [lead, worker, other, opened];
  assert.deepEqual(startedFamilies(tabs).map((/** @type {any} */ f) => [f.tab.id, f.children.map((/** @type {any} */ c) => c.id)]), [['lead', ['worker', 'opened']], ['other', []]]);
  assert.deepEqual(familyOf(tabs, 'opened').map((/** @type {any} */ t) => t.id), ['lead', 'worker', 'opened']);
  assert.deepEqual(familyOf(tabs, 'other'), []);
  assert.equal(backFrom(tabs, opened), 'worker');
  assert.equal(backFrom(tabs, lead), null);
});

test('an opener that is gone leaves the terminal on its own', () => {
  assert.deepEqual(startedFamilies([terminal('x', { openedBy: 'gone' })]).map((/** @type {any} */ f) => f.tab.id), ['x']);
});

test('Focus shows the focused terminal, or the first one in the layout', () => {
  assert.equal(shownInFocus([lead, worker, other], 'other'), other);
  assert.equal(shownInFocus([lead, worker, other], 'worker'), lead);
  assert.equal(shownInFocus([worker], 'worker'), null);
});

test('only the shown terminal is on screen, and the layout stays as it was', () => {
  const layout = JSON.stringify(ws.root);
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  assert.ok(isFocusView(ws));
  assert.equal(lead.view.el.classList.contains('tab-hidden'), false);
  assert.equal(other.view.el.classList.contains('tab-hidden'), true);
  assert.equal(isInView(other), false);
  focusTab(other);
  assert.equal(other.view.el.classList.contains('tab-hidden'), false);
  assert.equal(lead.view.el.classList.contains('tab-hidden'), true);
  setWorkspaceView(ws, WORKSPACE_VIEW.tiles);
  assert.equal(ws.view, undefined);
  assert.equal(lead.view.el.classList.contains('tab-hidden'), false);
  assert.equal(JSON.stringify(ws.root), layout);
});

test('one opened behind never takes the place of the terminal shown, which Tiles still gives it', () => {
  for (const view of [WORKSPACE_VIEW.focus, WORKSPACE_VIEW.agentic]) {
    setWorkspaceView(ws, view);
    const seen = new Set();
    const off = on(EVENTS.focusShown, () => seen.add(ws.focusId));
    const child = newTab({ profile: 'pwsh', wsId: WS, behind: true });
    off?.();
    assert.deepEqual([...seen], ['lead']);
    assert.equal(child.view.el.classList.contains('tab-hidden'), true);
    assert.equal(lead.view.el.classList.contains('tab-hidden'), false);
  }
  setWorkspaceView(ws, WORKSPACE_VIEW.tiles);
  assert.equal(newTab({ profile: 'pwsh', wsId: WS, behind: true }).id, ws.focusId);
});

test('one opened behind leaves the keyboard where it is in a page in front', () => {
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  let asked = 0;
  const page = { focus: () => { asked += 1; }, leave() {} };
  setFront(page);
  newTab({ profile: 'pwsh', wsId: WS, behind: true });
  takeAway(page);
  assert.equal(asked, 0);
});

test('a hidden worker shows in Focus while the user is in it, and hides again after', async () => {
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  focusTab(worker);
  await settled();
  assert.equal(worker.setAside, undefined);
  assert.equal(ws.focusId, 'worker');
  focusTab(other);
  await settled();
  assert.ok(worker.setAside);
  assert.equal(worker.peeked, undefined);
});

test('back to Tiles from a hidden worker: it hides, and its starter has the focus', () => {
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  focusTab(worker);
  setWorkspaceView(ws, WORKSPACE_VIEW.tiles);
  assert.ok(worker.setAside);
  assert.equal(ws.focusId, 'lead');
});

test('a terminal an agent opens doesn\'t take the place of the one shown, even a hidden one', async () => {
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  focusTab(worker);
  await settled();
  focusTab(other); // as a new terminal does when it opens
  goBackTo(ws, 'worker');
  await settled();
  assert.equal(ws.focusId, 'worker');
  assert.equal(worker.setAside, undefined);
});

test('hiding the one shown goes back to the terminal that started it', () => {
  worker.setAside = undefined;
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  focusTab(other);
  focusTab(worker);
  setAsideTab(worker);
  assert.equal(ws.focusId, 'lead');
});

test('what a terminal started is under it in the sidebar, in Tiles and in Focus: workers and terminals it opened', () => {
  inLayout('opened', { openedBy: 'worker', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.working, line: '' } });
  for (const view of [WORKSPACE_VIEW.tiles, WORKSPACE_VIEW.focus]) {
    setWorkspaceView(ws, view);
    assert.deepEqual(rows(), ['lead', '> worker', '> opened', 'other'], view);
    assert.equal(listed().match(/class="badge tiny"/g)?.length, 2, `${view}: only those under it have the smaller icon`);
    assert.match(listed(), /aria-expanded="true" title="Hide its agents"/, view);
  }
});

test('a shell among them makes them terminals, not agents', () => {
  inLayout('server', { openedBy: 'lead' });
  assert.match(listed(), /title="Hide its terminals"/);
});

test('a terminal whose opener is gone, or isn\'t a terminal, has a row of its own', () => {
  inLayout('phone', { openedBy: 'My phone' });
  assert.deepEqual(rows(), ['lead', '> worker', 'other', 'phone']);
});

test('folded in Focus, a row stands for what it started: it\'s the focused one while the user is in one of them', () => {
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  focusTab(worker);
  assert.deepEqual(focusedRows(), ['worker']);
  lead.workersFolded = true;
  assert.deepEqual(rows(), ['lead', 'other']);
  assert.deepEqual(focusedRows(), ['lead']);
});

test('only folded does the arrow say how many they are', () => {
  const count = /class="worker-fold"[^>]*><span>1<\/span>/;
  assert.doesNotMatch(listed(), count);
  lead.workersFolded = true;
  assert.match(listed(), count);
});

test('the fold says so while one of them needs the user', () => {
  inLayout('opened', { openedBy: 'lead', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.needsInput, line: '' } });
  lead.workersFolded = true;
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  assert.match(listed(), /class="worker-fold needs"[^>]*title="An agent needs you\nShow its agents"/);
});

test('the fold also says so for an agent that only asks for attention', () => {
  inLayout('opened', { openedBy: 'lead', agent: { kind: AGENT_KIND.claude, state: AGENT_STATE.attention, line: '' } });
  lead.workersFolded = true;
  assert.match(listed(), /class="worker-fold needs"/);
});

test('in Focus, what a terminal in a window of its own started has rows of its own, folded or not', () => {
  lead.detached = true;
  lead.workersFolded = true;
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  assert.deepEqual(rows(), ['lead', 'worker', 'other']);
});

test('going through a tab group\'s terminals in Focus leaves its shown tab for Tiles', () => {
  ws.root = split({ kind: 'tabs', items: [leaf('lead'), leaf('worker')], active: 'lead' }, leaf('other'));
  worker.setAside = undefined;
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  focusTab(worker);
  focusTab(other);
  assert.equal(ws.root.a.active, 'lead');
});

test('back to Tiles from a hidden terminal nobody started: a terminal in the layout has the focus', () => {
  delete worker.worker;
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  focusTab(worker);
  setWorkspaceView(ws, WORKSPACE_VIEW.tiles);
  assert.ok(worker.setAside);
  assert.equal(ws.focusId, 'lead');
});

test('a starter in a window of its own doesn\'t stand for what it started: they have rows of their own', () => {
  const tabs = [{ ...lead, detached: true }, worker, other];
  assert.deepEqual(startedFamilies(tabs).map((/** @type {any} */ f) => [f.tab.id, f.children.length]), [['lead', 0], ['worker', 0], ['other', 0]]);
});

test('output of a terminal Focus isn\'t showing marks it until it is on screen; in Tiles nothing is marked', () => {
  noteOutput(other);
  assert.equal(!!other.attention, false);
  setWorkspaceView(ws, WORKSPACE_VIEW.focus);
  noteOutput(lead);
  noteOutput(other);
  assert.deepEqual([!!lead.attention, other.attention], [false, true]);
  setWorkspaceView(ws, WORKSPACE_VIEW.tiles);
  assert.equal(other.attention, false);
});
