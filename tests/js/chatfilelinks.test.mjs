// @ts-check
// Tests that a text file named in a chat opens in Notepad, in the chat's workspace (js/compactlinks.js), and other
// files where they did.
// Run with: node --test tests/js/chatfilelinks.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { menuLabels, clickMenuRow, closeMenus } from './domstub.mjs';

/** @type {any[]} */
let sent = [];
/** @type {(message: string) => void} */
let answer = () => {};
/** What the host finds behind each path. @type {Record<string, any>} */
const FOUND = {
  'docs/plan.md': { path: 'D:\\shop\\docs\\plan.md' },
  'docs/plan.md:12': { path: 'D:\\shop\\docs\\plan.md', line: 12 },
  'src/total.ts': { path: 'D:\\shop\\src\\total.ts' },
  'README.md': { path: 'D:\\shop\\README.md' },
  'docs/my plan.md': { path: 'D:\\shop\\docs\\my plan.md' },
  'docs/old.md': { path: 'D:\\shop\\docs\\old.md', folder: true },
};
/** What it finds only by its name. @type {Record<string, any>} */
const BY_NAME = { 'css/app.css': { path: 'D:\\shop\\web\\css\\app.css' }, 'MEMORY.md': { path: 'C:\\me\\memory\\MEMORY.md' }, 'total.ts:7': { path: 'D:\\shop\\src\\total.ts', line: 7 } };
const GIT = { web: 'https://github.com/a/shop', local: ['work/here', 'docs/old.md'], pushed: ['work/there'] };
/** @type {any} */ (globalThis.window).external = {
  receiveMessage: (/** @type {(message: string) => void} */ fn) => { answer = fn; },
  sendMessage: (/** @type {string} */ json) => {
    const m = JSON.parse(json);
    sent.push(m);
    const found = FOUND[m.text] ?? (m.byName ? BY_NAME[m.text] : undefined);
    if (m.type === 'gitview:names') answer(JSON.stringify({ type: 'gitview:result', requestId: m.requestId, data: GIT, error: null }));
    if (m.type === 'changes:resolve') answer(JSON.stringify({ type: 'changes:resolved', requestId: m.requestId, path: null, line: null, error: null, folder: false, ...found }));
  },
};

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, EVENTS } = await import(`${js}store.js`);
const { lineLinks, clickLink } = await import(`${js}compactlinks.js`);
const { wordsHtml } = await import(`${js}chatlinktext.js`);

/** @type {any[]} */
let opened = [];
on(EVENTS.openFilePage, (/** @type {any} */ file) => opened.push(file));
const settled = () => new Promise(resolve => setImmediate(resolve));

let id = 0;
/** @type {any} */ let tab;
/** @type {any} */ let ws;
beforeEach(() => {
  sent = [];
  opened = [];
  ws = { id: 'w', name: 'Shop', cwd: 'D:\\shop' };
  state.workspaces = [ws];
  tab = { id: `t${++id}`, wsId: 'w', cwd: 'D:\\shop' };
  state.settings.changes = { ...state.settings.changes, enabled: true, links: true };
});

/** A text as the chat draws it, once its paths are known. @param {string} text */
async function drawn(text) {
  const line = /** @type {any} */ ({ key: 'k', kind: 'reply', text });
  lineLinks(tab, [line], () => {}).paths(line);
  await settled();
  return wordsHtml(text, lineLinks(tab, [line], () => {}).paths(line));
}

/** Clicks the first link of a drawn text. @param {string} html @param {boolean} [ctrlKey] */
async function click(html, ctrlKey = false) {
  const span = /<span class="cv-link"([^>]*)>/.exec(html)?.[1] ?? '';
  const link = {
    dataset: { link: /data-link="([^"]*)"/.exec(span)?.[1] }, ownerDocument: { getSelection: () => null },
    hasAttribute: (/** @type {string} */ name) => new RegExp(`(^|\\s)${name}(\\s|=|$)`).test(span), getAttribute: (/** @type {string} */ name) => (name.startsWith('data-branch') ? new RegExp(`${name}="([^"]*)"`).exec(span)?.[1] ?? null : null),
  };
  sent = [];
  clickLink(tab, /** @type {any} */ ({ ctrlKey, target: { closest: (/** @type {string} */ selector) => (selector === '.cv-link' ? link : null) } }));
  await settled();
}

test('a click on a text file opens it in Notepad in the chat’s workspace', async () => {
  const html = await drawn('The plan is in docs/plan.md.');
  assert.match(html, /title="docs\/plan\.md\nClick to open it in Notepad"/);
  await click(html);
  assert.deepEqual(opened.map(f => [f.path, f.ws, f.line]), [['D:\\shop\\docs\\plan.md', ws, null]]);
});

test('Ctrl+click does the same, and a line number goes along', async () => {
  await click(await drawn('See docs/plan.md:12'), true);
  assert.deepEqual(opened.map(f => [f.path, f.line]), [['D:\\shop\\docs\\plan.md', 12]]);
});

test('what Notepad can’t open goes to the preview, as before', async () => {
  await click(await drawn('docs/plan.md'));
  sent = [];
  opened[0].instead();
  await settled();
  assert.ok(sent.some(m => m.type !== 'changes:resolve' && JSON.stringify(m).includes('plan.md')), JSON.stringify(sent));
});

test('a click opens code and folders too, not in Notepad', async () => {
  for (const text of ['src/total.ts', 'docs/old.md']) {
    const html = await drawn(text);
    assert.doesNotMatch(html, /Notepad/);
    await click(html);
    assert.notDeepEqual(sent, []);
    assert.deepEqual(opened, []);
  }
});

test('a file on another machine isn’t one Notepad can open', async () => {
  tab.remoteCwd = '/home/me';
  const html = await drawn('docs/plan.md');
  assert.doesNotMatch(html, /Notepad/);
  await click(html, true);
  assert.deepEqual(opened, []);
});

test('a web address opens with one click, whatever the terminal’s setting says', async () => {
  state.settings.terminal = { ...state.settings.terminal, linkClick: 'ctrl' };
  await click(await drawn('See https://a.b/c'));
  assert.deepEqual(sent.map(m => [m.type, m.url]), [['open:url', 'https://a.b/c']]);
});

test('a named link’s file is found by its address alone, with its line, spaces and file:///', async () => {
  for (const [target, path] of [['README.md', 'README.md'], ['docs/plan.md#L12', 'docs/plan.md:12'], ['docs/plan.md#goals', 'docs/plan.md'],
    ['<docs/my plan.md>', 'docs/my plan.md'], ['docs/my%20plan.md', 'docs/my plan.md'], ['docs/plan.md "The plan"', 'docs/plan.md']]) {
    const html = await drawn(`See [the plan](${target}).`);
    assert.match(html, new RegExp(`^See <span class="cv-link" data-link="${path}"[^>]*><span class="cv-link-tie"><svg.*</svg>the</span> plan</span>\\.$`), target);
  }
  assert.equal(await drawn('See [the plan](missing.md).'), 'See [the plan](missing.md).');
});

test('a file’s name written as code opens wherever the file is, and its tooltip says where', async () => {
  const html = await drawn('Your `MEMORY.md` is over its limit.');
  assert.match(html, /title="C:\\me\\memory\\MEMORY\.md\nClick to open it in Notepad"/);
  await click(html);
  assert.deepEqual(opened.map(f => f.path), ['C:\\me\\memory\\MEMORY.md']);
  assert.match(await drawn('**Fixed in `total.ts:7`**'), /^<b>Fixed in <span class="cv-link" data-link="total\.ts:7"/);
  assert.match(await drawn('`css/app.css`'), /^<span class="cv-link"/);
  assert.equal(await drawn('See [the look](css/app.css).'), 'See [the look](css/app.css).', 'an address isn’t guessed');
  assert.equal(await drawn('On `feature/a` and `v1.2.3`, `none.md`'), 'On <code>feature/a</code> and <code>v1.2.3</code>, <code>none.md</code>');
});

test('an issue named in the chat opens on GitHub, a branch in the Git window, pushed or not', async () => {
  /** @type {any[]} */
  const git = [];
  on(EVENTS.openGit, (/** @type {any} */ asked) => git.push(asked));
  await click(await drawn('Fixes #12'));
  assert.deepEqual(sent.map(m => m.url), ['https://github.com/a/shop/issues/12']);
  await click(await drawn('On `work/there`'));
  assert.deepEqual(sent, []);
  await click(await drawn('On `work/here`'));
  assert.deepEqual(sent, []);
  const asked = { folder: 'D:\\shop', show: 'branches' };
  assert.deepEqual(git, [{ ...asked, branch: 'refs/remotes/origin/work/there' }, { ...asked, branch: 'refs/heads/work/here' }]);
});

test('mentions don’t need the setting for paths, and a real path stays a path', async () => {
  assert.match(await drawn('docs/old.md'), /data-folder/);
  state.settings.changes = { ...state.settings.changes, links: false };
  assert.match(await drawn('docs/plan.md for #12'), /^docs\/plan\.md for <span/);
});

test('the arrow on a branch asks: the Git window or GitHub, once it’s pushed', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  let ref = 'refs/remotes/origin/work/there';
  /** @type {any[]} */
  const git = [];
  on(EVENTS.openGit, (/** @type {any} */ asked) => git.push(asked));
  const doc = globalThis.document, arrow = doc.createElement('span');
  const link = { dataset: { link: 'work/there' }, ownerDocument: { getSelection: () => null }, getAttribute: (/** @type {string} */ name) => (name === 'data-branch' ? ref : null), hasAttribute: () => false };
  const target = { closest: (/** @type {string} */ selector) => (selector === '.cv-link' ? link : arrow) };
  sent = [];
  const open = async () => {
    closeMenus();
    clickLink(tab, /** @type {any} */ ({ target }));
    await settled();
    sent = [];
  };
  await open();
  assert.deepEqual(menuLabels(), ['Open in the Git window', 'Open on GitHub']);
  clickMenuRow('Open on GitHub');
  assert.deepEqual([git, sent.map(m => m.url)], [[], ['https://github.com/a/shop/tree/work/there']]);
  ref = 'refs/heads/work/here';
  await open();
  clickMenuRow('Open on GitHub');
  assert.deepEqual(sent, [], 'not pushed');
  GIT.pushed.push('work/here');
  t.mock.timers.tick(60_000);
  await open();
  clickMenuRow('Open on GitHub');
  assert.deepEqual(sent.map(m => m.url), ['https://github.com/a/shop/tree/work/here']);
  await open();
  clickMenuRow('Open in the Git window');
  assert.deepEqual([git, sent], [[{ folder: 'D:\\shop', show: 'branches', branch: 'refs/heads/work/here' }], []]);
});
