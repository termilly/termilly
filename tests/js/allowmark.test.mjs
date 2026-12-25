// Tests for where "Allow everything" on a terminal shows (src/Termilly.Desktop/wwwroot/js/allowmark.js): the checkbox in
// the terminal menu after Always send notifications, for Claude Code and Codex only; the "Allows everything" mark in the
// header, whose click turns it off; and the open lock on the terminal's sidebar row.
// Run with: node --test tests/js/allowmark.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { menuLabels, menuShape, clickMenuRow, closeMenus, sentToHost } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { state, emit, EVENTS } = await import(`${js}/store.js`);
const { AGENT_KIND, AGENT_STATE } = await import(`${js}/constants.js`);
const { PAGE } = await import(`${js}/protocol.js`);
const { ICONS } = await import(`${js}/ui.js`);
const { openTabMenu } = await import(`${js}/tabmenu.js`);
const { buildHeader } = await import(`${js}/header.js`);
const { allowLockHtml, lockOnRow, ALLOW_MARK, ALLOW_MARK_HTML } =await import(`${js}/allowmark.js`);
const source = name => readFileSync(new URL(`${js}/${name}`, import.meta.url), 'utf8');

const { HOST } = await import(`${js}/protocol.js`);
const { receiveFromHost } = await import(`${js}/host.js`);

const LABEL = 'Allow everything';
/** The list the header's mark opens (js/allowedpop.js). */
const allowedPop = () => globalThis.document.body.children.find(c => c.isConnected && c.className.includes('al-pop'));
let tabs = 0;

/** A terminal running an agent of `kind` (none: a plain shell). @param {string | null} kind @param {object} [over] */
function terminal(kind, over = {}) {
  const id = `am${++tabs}`;
  const agent = kind ? { kind, state: AGENT_STATE.working, source: 'hooks', at: Date.now() } : null;
  const tab = /** @type {any} */ ({ id, wsId: 'w1', tags: [], view: null, agent, interactive: kind ?? undefined, ...over });
  state.tabs.set(id, tab);
  return tab;
}

const told = tab => sentToHost.filter(m => m.type === PAGE.agentAllowEverything && m.id === tab.id).map(m => m.on);

beforeEach(() => { closeMenus(); sentToHost.length = 0; });

test('the terminal menu has Allow everything right after Always send notifications, for Claude Code and Codex', () => {
  for (const kind of [AGENT_KIND.claude, AGENT_KIND.codex]) {
    openTabMenu(terminal(kind), { x: 1, y: 1 });
    const labels = menuLabels();
    assert.equal(labels[labels.indexOf('Always send notifications') + 1], LABEL, kind);
    closeMenus();
  }
});

test('a shell, or an agent Termilly answers nothing for, has no Allow everything in its menu', () => {
  for (const kind of [null, AGENT_KIND.openCode]) {
    openTabMenu(terminal(kind), { x: 1, y: 1 });
    assert.ok(!menuLabels().includes(LABEL), String(kind));
    closeMenus();
  }
});

test('the menu item turns it on, shows it checked, and turns it off again', () => {
  const tab = terminal(AGENT_KIND.claude);
  openTabMenu(tab, { x: 1, y: 1 });
  assert.ok(menuShape().includes(LABEL));
  clickMenuRow(LABEL);
  assert.equal(tab.allowEverything, true);
  assert.deepEqual(told(tab), [true]);
  closeMenus();
  openTabMenu(tab, { x: 1, y: 1 });
  assert.ok(menuShape().includes(`*${LABEL}`));
  clickMenuRow(LABEL);
  assert.equal(tab.allowEverything, undefined);
  assert.deepEqual(told(tab), [true, false]);
});

test('the header shows "Allows everything" while it is on, and Turn off in its list turns it off', () => {
  const tab = terminal(AGENT_KIND.codex);
  tab.view = { el: globalThis.document.createElement('div') };
  const header = buildHeader(tab);
  const mark = header.querySelector(ALLOW_MARK);
  assert.equal(mark.hidden, true);
  tab.allowEverything = true;
  emit(EVENTS.tab, tab);
  assert.equal(mark.hidden, false);
  mark.click();
  assert.equal(tab.allowEverything, true, 'a click only opens the list');
  allowedPop().dispatch('click', { target: { closest: sel => (sel === '[data-allow-off]' ? {} : null) } });
  assert.equal(tab.allowEverything, undefined);
  assert.deepEqual(told(tab), [false]);
  assert.equal(mark.hidden, true);
});

test('the mark counts what the hook allowed, and its list has it, the newest first', () => {
  const tab = terminal(AGENT_KIND.claude, { allowEverything: true });
  tab.view = { el: globalThis.document.createElement('div') };
  const mark = buildHeader(tab).querySelector(ALLOW_MARK);
  const counter = mark.querySelector('.allow-count');
  assert.equal(counter.hidden, true);
  receiveFromHost({ type: HOST.agentAllowed, id: tab.id, tool: 'Bash', what: 'npm test' });
  tab.agent = { ...tab.agent, tool: 'Edit', target: 'src/a.js' };
  receiveFromHost({ type: HOST.agentAllowed, id: tab.id, tool: 'Edit', what: null });
  assert.equal(counter.hidden, false);
  assert.equal(counter.textContent, '2');
  mark.click();
  const list = allowedPop().innerHTML;
  assert.ok(list.indexOf('src/a.js') < list.indexOf('npm test'));
  assert.ok(list.includes('src/a.js') && list.includes('npm test'));
  // One more while it's open shows at once, its text escaped.
  receiveFromHost({ type: HOST.agentAllowed, id: tab.id, tool: 'Bash', what: 'echo <b>' });
  assert.ok(allowedPop().innerHTML.includes('echo &lt;b&gt;'));
  // A tool with no details isn't given what another one worked on.
  receiveFromHost({ type: HOST.agentAllowed, id: tab.id, tool: 'WebFetch', what: null });
  assert.ok(allowedPop().innerHTML.includes('<b>WebFetch</b><code></code>'));
  mark.click();
  assert.equal(allowedPop(), undefined);
});

test('the header mark says "Allows everything" with the open lock, beside the other access mark', () => {
  assert.ok(ALLOW_MARK_HTML.endsWith(`hidden>${ICONS.unlock}Allows everything<b class="allow-count" hidden></b></button>`));
  assert.match(source('header.js'), /<span class="access-mark" hidden><\/span>\s*\$\{ALLOW_MARK_HTML\}/);
});

test("the sidebar row has the open lock while it's on, titled Allows everything", () => {
  const tab = terminal(AGENT_KIND.claude);
  assert.equal(allowLockHtml(tab), '');
  tab.allowEverything = true;
  const lock = allowLockHtml(tab);
  assert.ok(lock.includes('title="Allows everything"'));
  assert.ok(lock.includes(ICONS.unlock));
});

test('the lock takes the activity mark\'s place at the row\'s end, and stays after the name while one shows', () => {
  const tab = terminal(AGENT_KIND.claude);
  tab.allowEverything = true;
  assert.deepEqual(lockOnRow(tab, false), { afterName: '', atEnd: allowLockHtml(tab).replace('class="allow-lock"', 'class="allow-lock at-end"') });
  assert.deepEqual(lockOnRow(tab, true), { afterName: allowLockHtml(tab), atEnd: '' });
  tab.allowEverything = false;
  assert.deepEqual(lockOnRow(tab, false), { afterName: '', atEnd: '' });
  assert.deepEqual(lockOnRow(tab, true), { afterName: '', atEnd: '' });
  assert.match(source('sidebar.js'), /<span class="name">\$\{escapeHtml\(shownName\(tab\)\)\}<\/span>\$\{lock\.afterName\}/);
  // The stop button swaps with the spinner inside the chips, so nothing before them moves on hover.
  assert.match(source('sidebar.js'), /\$\{activity\}\$\{stop\}\$\{lock\.atEnd\}<\/span>/);
});
