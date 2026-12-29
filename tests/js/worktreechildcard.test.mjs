// @ts-check
// Tests for the done card of a child terminal (src/Termilly.Desktop/wwwroot/js/worktreeasks.js chatsOf, worktreedone.js,
// workercards.js): in its own chat, its parent's, or both, as Settings says; and its files, which open in the Git window.
// Run with: node --test tests/js/worktreechildcard.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sentToHost } from './domstub.mjs';

/** @type {any} */ (globalThis.document).removeEventListener = () => {};
const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, emit, on, EVENTS } = await import(`${js}store.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);
const { SETTING_VALUES } = await import(`${js}constants.js`);
const { wireDone, doneHtml } = await import(`${js}worktreedone.js`);
const { workersHtml } = await import(`${js}workercards.js`);
const { workNotes, askIn, heldWork } = await import(`${js}worktreeasks.js`);
const { placeOf } = await import(`${js}worktreedonerules.js`);
const { childCardItems } = await import(`${js}childcardmenu.js`);
await import(`${js}notify.js`);
const { closeAsking } = await import(`${js}worktreeclose.js`);


const QUESTION = /Where does the work go/;
const WHERE = SETTING_VALUES.childCard;
const FILES = ['a.js', 'b.js', 'c.js', 'd.js', 'e.js', 'f.js', 'src/{old.js => new.js}', 'h.js'].map(path => ({ path, added: 1, removed: 0 }));
const WORK = { branch: 'agent/x', base: 'main', from: 'a1', head: 'h1', commits: 1, files: FILES, uncommitted: 0, conflicts: [], exists: true };

async function settled() {
  for (let i = 0; i < 20; i++) {
    for (const m of sentToHost.splice(0)) {
      if (m.requestId) receiveFromHost({ type: HOST.worktreeReply, requestId: m.requestId, ok: true, work: m.type === PAGE.worktreeWork ? WORK : undefined, data: { available: false } });
    }
    await new Promise(resolve => setImmediate(resolve));
  }
}

/** @param {string} id @param {object} [extra] */
function open(id, extra = {}) {
  const tab = /** @type {any} */ ({ id, wsId: 'w1', name: id, tags: [], compactView: 'minimal', agentTurns: 1, agent: { state: 'done', at: 1, unread: false, source: 'hooks', kind: 'claude' }, ...extra });
  state.tabs.set(id, tab);
  const drawn = { times: 0 };
  /** @type {Record<string, (e: any) => void>} */
  const wired = {};
  wireDone(tab, /** @type {any} */ ({ addEventListener: (/** @type {string} */ type, /** @type {any} */ fn) => { wired[type] = fn; }, querySelectorAll: () => [] }), () => { drawn.times++; }, () => {});
  /** Clicks what has these attributes, on the card of `of`. @param {Record<string, string>} has @param {string} [of] */
  const press = async (has, of) => {
    const box = { getAttribute: () => of, querySelectorAll: () => [], closest: () => null };
    wired.click({ target: { closest: (/** @type {string} */ sel) => { const name = sel.slice(1, -1); return name === 'data-done-of' ? (of ? box : null) : name in has ? { getAttribute: () => has[name] } : null; } } });
    await settled();
  };
  return { tab, drawn, press };
}

/** A terminal and one started from its chat, in a worktree, which is done. @param {string} where @param {object} [parentIs] @param {object} [childIs] */
async function family(where, parentIs = {}, childIs = {}) {
  state.settings.agents.childCard = where;
  const parent = open('parent', parentIs);
  const child = open('child', { worktree: { repo: '/r', path: '/x', branch: 'agent/x', base: 'main' }, startedFrom: { parent: 'parent', name: 'parent', branch: 'main', at: 1, knows: 'prompt' }, ...childIs });
  emit(EVENTS.agent, child.tab);
  await settled();
  return { parent, child };
}
const shows = (/** @type {any} */ { parent, child }) => ({ parent: QUESTION.test(workersHtml(parent.tab)), child: QUESTION.test(doneHtml(child.tab)) });

afterEach(() => { for (const tab of [...state.tabs.values()]) { state.tabs.delete(tab.id); emit(EVENTS.tabClosed, tab); } });

test('a child’s card is in both chats, or in the one Settings says', async () => {
  assert.deepEqual(shows(await family(WHERE.both)), { parent: true, child: true });
  assert.deepEqual(shows(await family(WHERE.parent)), { parent: true, child: false });
  assert.deepEqual(shows(await family(WHERE.child)), { parent: false, child: true });
});

test('one opened by another terminal’s agent counts as its child too', async () => {
  assert.deepEqual(shows(await family(WHERE.parent, {}, { startedFrom: undefined, openedBy: 'parent' })), { parent: true, child: false });
});

test('a parent with no Chat to show leaves the card to the child', async () => {
  const both = await family(WHERE.parent, { compactView: undefined });
  assert.deepEqual(shows(both), { parent: false, child: true });
  const before = both.child.drawn.times;
  both.parent.tab.compactView = 'minimal';
  emit(EVENTS.tab, both.parent.tab);
  assert.deepEqual(shows(both), { parent: true, child: false });
  both.parent.tab.compactView = undefined;
  emit(EVENTS.tab, both.parent.tab);
  assert.ok(both.child.drawn.times > before, 'the card is back in its own chat');
  assert.deepEqual(shows(await family(WHERE.parent, { agent: null })), { parent: false, child: true });
});

test('a child whose own terminal shows no Chat has its card in the parent’s, which waits for the user', async () => {
  const both = await family(WHERE.both, {}, { compactView: undefined });
  assert.equal(shows(both).parent, true);
  assert.deepEqual(workNotes().map((/** @type {any} */ n) => [n.tabId, n.detail.startsWith('child: ')]), [['parent', true]]);
});

test('a child whose agent is gone has no Chat either: the parent’s asks', async () => {
  const { child } = await family(WHERE.both);
  child.tab.agent = null;
  assert.deepEqual(workNotes().map((/** @type {any} */ n) => n.tabId), ['parent']);
});

test('the chat a card leaves is drawn again, and so is the parent’s when a worker holds it', async () => {
  const both = await family(WHERE.parent, { compactView: undefined });
  const left = both.child.drawn.times;
  both.parent.tab.compactView = 'minimal';
  emit(EVENTS.tab, both.parent.tab);
  assert.ok(both.child.drawn.times > left);
  const held = both.parent.drawn.times;
  open('helper', { worker: { parent: 'child', agent: 'codex', job: 'Tests', state: 'working', started: true, turnOpen: true } });
  const wired = both.parent.drawn.times;
  emit(EVENTS.workers, both.child.tab);
  assert.ok(wired >= held && both.parent.drawn.times > wired);
  assert.equal(workersHtml(both.parent.tab), '');
});

test('in both chats, it asks the user once, from its own', async () => {
  const { parent, child } = await family(WHERE.both);
  assert.deepEqual(workNotes().map((/** @type {any} */ n) => n.tabId), ['child']);
  assert.equal(askIn(parent.tab), null);
  assert.ok(askIn(child.tab));
});

test('the parent’s chat has it once the child is done', async () => {
  const both = await family(WHERE.both);
  both.child.tab.agent = { ...both.child.tab.agent, state: 'working' };
  assert.equal(workersHtml(both.parent.tab), '');
  assert.equal(doneHtml(both.child.tab), '', 'nor its own, while it works');
});

/** What a terminal's agent reports; prompted: the user's next prompt started it. @param {any} tab @param {string} says @param {boolean} [prompted] */
async function reports(tab, says, prompted = false) {
  if (prompted) tab.agentTurns++;
  tab.agent = { ...tab.agent, state: says, at: tab.agent.at + 1 };
  emit(EVENTS.agent, tab);
  await settled();
}

test('a prompt puts the card away until its turn ends, each time, until the user answers the card', async () => {
  const { child } = await family(WHERE.child);
  for (let prompts = 0; prompts < 2; prompts++) {
    assert.match(doneHtml(child.tab), QUESTION);
    await reports(child.tab, 'working', true);
    assert.equal(doneHtml(child.tab), '');
    await reports(child.tab, 'needs-input');
    assert.equal(doneHtml(child.tab), '', 'the agent asks something meanwhile: still away');
    await reports(child.tab, 'done');
  }
  assert.match(doneHtml(child.tab), QUESTION);
  await child.press({ 'data-done': 'keep' });
  await reports(child.tab, 'working', true);
  assert.match(doneHtml(child.tab), /resting/, 'answered: its line stays');
  await reports(child.tab, 'done');
  assert.match(doneHtml(child.tab), /resting/);
});

test('a prompt in the parent\'s chat puts the child\'s card there away, with its Needs you row, until that turn ends', async () => {
  const both = await family(WHERE.parent);
  await reports(both.parent.tab, 'working', true);
  assert.deepEqual(shows(both), { parent: false, child: false });
  assert.deepEqual(workNotes(), []);
  assert.equal(heldWork().length, 1, 'known, so it does not alert again');
  await reports(both.parent.tab, 'done');
  assert.deepEqual(shows(both), { parent: true, child: false });
  assert.equal(workNotes().length, 1);
});

test('a turn stopped with no report of it (interrupted, or its terminal starts over) brings the cards back too', async () => {
  for (const left of [{ state: 'idle' }, null]) {
    const both = await family(WHERE.parent);
    await reports(both.parent.tab, 'working', true);
    assert.deepEqual(shows(both), { parent: false, child: false });
    const { agent } = both.parent.tab, drawn = both.parent.drawn.times;
    both.parent.tab.agent = left && { ...agent, ...left };
    emit(EVENTS.tab, both.parent.tab);
    await settled();
    if (left) assert.ok(both.parent.drawn.times > drawn); // else its Chat is gone until the agent is back
    both.parent.tab.agent = { ...agent, state: 'idle' };
    assert.deepEqual(shows(both), { parent: true, child: false });
    assert.equal(workNotes().length, 1);
  }
  const { child } = await family(WHERE.child);
  await reports(child.tab, 'working', true);
  const drawn = child.drawn.times;
  child.tab.agent = { ...child.tab.agent, state: 'idle' };
  emit(EVENTS.tab, child.tab);
  await settled();
  assert.ok(child.drawn.times > drawn, 'its own chat is drawn again');
  assert.match(doneHtml(child.tab), QUESTION);
});

test('a card in its own chat too stays there while the parent works; one that comes during that turn shows', async () => {
  const both = await family(WHERE.both);
  await reports(both.parent.tab, 'working', true);
  assert.deepEqual(shows(both), { parent: false, child: true });
  assert.equal(workNotes().length, 1);
  await reports(both.parent.tab, 'done');
  await reports(both.child.tab, 'working', true);
  await reports(both.parent.tab, 'working', true);
  await reports(both.child.tab, 'done');
  assert.deepEqual(shows(both), { parent: true, child: true });
});

test('what is pressed in one chat shows in the other, and closing either end redraws', async () => {
  const both = await family(WHERE.both);
  const before = both.child.drawn.times;
  await both.parent.press({ 'data-done': 'files' }, 'child');
  assert.ok(both.child.drawn.times > before);
  assert.match(doneHtml(both.child.tab), /aria-expanded="true"/);
  assert.match(workersHtml(both.parent.tab), /aria-expanded="true"/);
  const drawn = both.parent.drawn.times;
  state.tabs.delete('child');
  emit(EVENTS.tabClosed, both.child.tab);
  assert.ok(both.parent.drawn.times > drawn);
  assert.equal(workersHtml(both.parent.tab), '');
});

test('the ways of two cards on one page are picked apart', async () => {
  const both = await family(WHERE.both);
  const nameOf = (/** @type {string} */ html) => /type="radio" name="([^"]+)"/.exec(html)?.[1];
  assert.notEqual(nameOf(workersHtml(both.parent.tab)), nameOf(doneHtml(both.child.tab)));
});

test('a file opens in Git at its changes, in the workspace of the chat clicked in, and the list as a whole does too', async () => {
  const { parent, child } = await family(WHERE.both);
  const opened = /** @type {any[]} */ ([]);
  on(EVENTS.openGit, (/** @type {any} */ at) => opened.push(at));
  assert.match(doneHtml(child.tab), /8 changed files[^]*\+8[^]*data-done="see">Open in Git/, 'folded at first, the Git window a click away');
  assert.doesNotMatch(doneHtml(child.tab), /data-done-file/);
  await child.press({ 'data-done': 'files' });
  assert.match(doneHtml(child.tab), /<button class="cv-done-file" data-done-file="a\.js"/);
  assert.match(doneHtml(child.tab), /data-done="see">Open in Git/);
  await parent.press({ 'data-done-file': 'a.js' }, 'child');
  const commit = { hash: 'h1', since: 'a1', title: 'On agent/x' };
  assert.deepEqual(opened, [{ folder: '/x', show: 'history', commit: { ...commit, path: 'a.js' }, pageOf: parent.tab }]);
  await child.press({ 'data-done': 'see' });
  assert.deepEqual([opened[1].commit, opened[1].pageOf], [commit, child.tab]);
});

test('a moved file is looked for where it is now', () => {
  assert.equal(placeOf('src/{old.js => new.js}'), 'src/new.js');
  assert.equal(placeOf('src/{sub => }/a.js'), 'src/a.js');
  assert.equal(placeOf('a.js => lib/b.js'), 'lib/b.js');
  assert.equal(placeOf('src/a.js'), 'src/a.js');
});

test('until Settings say otherwise the parent has the card, and asks', async () => {
  const both = await family(WHERE.default);
  assert.deepEqual(shows(both), { parent: true, child: false });
  assert.deepEqual(workNotes().map((/** @type {any} */ n) => n.tabId), ['parent']);
  assert.ok(askIn(both.parent.tab));
  assert.equal(askIn(both.child.tab), null);
});

/** Where a click on the child’s desktop notification goes. */
function clickedToast() {
  const view = () => ({
    el: globalThis.document.createElement('div'), body: globalThis.document.createElement('div'),
    term: { focus() {}, scrollToBottom() {}, buffer: { active: { viewportY: 0, baseY: 0, cursorY: 0 } } },
  });
  const [a, b] = ['parent', 'child'].map(tabId => ({ kind: 'leaf', tabId }));
  for (const tab of state.tabs.values()) tab.view = /** @type {any} */ (view());
  const ws = /** @type {any} */ ({ id: 'w1', name: 'One', color: '#58a6ff', cwd: null, focusId: null, root: { kind: 'split', dir: 'row', ratio: 0.5, a, b } });
  state.workspaces = [ws];
  state.activeId = 'w1';
  receiveFromHost({ type: HOST.focusTerminal, id: 'child' });
  return ws.focusId;
}

test('a click on the child’s desktop notification goes where its Needs you row does: the chat with the card', async () => {
  await family(WHERE.parent);
  assert.equal(clickedToast(), 'parent');
  for (const where of [WHERE.both, WHERE.child]) {
    await family(where);
    assert.equal(clickedToast(), 'child');
  }
});

test('a child that asks something itself, or has no card waiting, is gone to itself', async () => {
  const { child } = await family(WHERE.parent);
  for (const says of ['needs-input', 'attention', 'error', 'working']) {
    child.tab.agent = { ...child.tab.agent, state: says };
    assert.equal(clickedToast(), 'child', says);
  }
  child.tab.agent = { ...child.tab.agent, state: 'done' };
  child.tab.worktree.ask.open = false;
  assert.equal(clickedToast(), 'child');
});

test('a child’s card has a menu for whose chat it is in, in either chat', async () => {
  const { parent, child } = await family(WHERE.both);
  assert.match(workersHtml(parent.tab), /data-child-card/);
  assert.match(doneHtml(child.tab), /data-child-card/);
  const items = /** @type {any[]} */ (childCardItems());
  assert.deepEqual(items.filter(i => i.picked).map(i => i.label), ['Both chats']);
  items.find(i => i.label === 'Parent’s chat').action();
  assert.equal(state.settings.agents.childCard, WHERE.parent);
  assert.deepEqual(shows({ parent, child }), { parent: true, child: false });
  assert.deepEqual(workNotes().map((/** @type {any} */ n) => n.tabId), ['parent']);
});

test('a card that can only be in one chat has no such menu', async () => {
  const alone = await family(WHERE.both, {}, { startedFrom: undefined });
  assert.match(doneHtml(alone.child.tab), QUESTION);
  assert.doesNotMatch(doneHtml(alone.child.tab), /data-child-card/);
  const native = await family(WHERE.parent, { compactView: undefined });
  assert.doesNotMatch(doneHtml(native.child.tab), /data-child-card/);
  const childNative = await family(WHERE.parent, {}, { compactView: undefined });
  assert.match(workersHtml(childNative.parent.tab), QUESTION);
  assert.doesNotMatch(workersHtml(childNative.parent.tab), /data-child-card/);
  const same = await family(WHERE.both, { worktree: { repo: '/r', path: '/x', branch: 'agent/x', base: 'main' } });
  assert.doesNotMatch(doneHtml(same.child.tab), /data-child-card/);
  const worker = await family(WHERE.both, {}, { startedFrom: undefined, worker: { parent: 'parent', agent: 'codex', job: 'Tests', state: 'reported' } });
  assert.match(workersHtml(worker.parent.tab), QUESTION);
  assert.doesNotMatch(workersHtml(worker.parent.tab), /data-child-card/);
});

const REPLY = '## Done\n\n**Closing** a terminal asks first. It keeps `the worktree`. A third sentence.\n\n- a.js';

test('in its parent’s chat, a child’s card says in short what it did; its own chat has the whole answer', async () => {
  const { parent, child } = await family(WHERE.both, {}, { agent: { state: 'done', at: 1, unread: false, source: 'hooks', kind: 'claude', message: 'Closing', reply: REPLY } });
  assert.match(workersHtml(parent.tab), /cv-done-summary[^>]*>Closing a terminal asks first\. It keeps the worktree\.</);
  assert.doesNotMatch(doneHtml(child.tab), /cv-done-summary/);
  // After a restart its agent has said nothing yet.
  child.tab.agent = { ...child.tab.agent, state: 'idle', message: 'Waiting for your input', reply: null };
  assert.match(workersHtml(parent.tab), /Closing a terminal asks first/);
});

test('a terminal kept out of history keeps no summary, and one with nothing said shows none', async () => {
  const said = { state: 'done', at: 1, unread: false, source: 'hooks', kind: 'claude', message: 'It is done.' };
  const secret = await family(WHERE.both, {}, { noHistory: true, agent: said });
  assert.match(workersHtml(secret.parent.tab), /It is done\./);
  assert.equal(secret.child.tab.worktree.said, undefined);
  assert.doesNotMatch(workersHtml((await family(WHERE.both)).parent.tab), /cv-done-summary/);
});

test('closed by the user: the card stays while they are asked, and leaves the parent’s chat once they confirm', async () => {
  state.workspaces = [];
  const { parent, child } = await family(WHERE.parent);
  const layer = () => globalThis.document.body.children.filter((/** @type {any} */ e) => e.className === 'modal-layer').at(-1)?.firstElementChild;
  closeAsking(child.tab);
  await settled();
  assert.match(workersHtml(parent.tab), QUESTION);
  const before = parent.drawn.times;
  layer().querySelector('[data-ok]').click();
  await settled();
  assert.equal(state.tabs.has('child'), false);
  assert.equal(workersHtml(parent.tab), '');
  assert.ok(parent.drawn.times > before, 'drawn again without it');
});

test('a chat with nothing to ask about shows no menu either', async () => {
  const both = await family(WHERE.both);
  both.child.tab.agent = { ...both.child.tab.agent, state: 'working' };
  assert.equal(workersHtml(both.parent.tab), '');
});
