// @ts-check
// Tests for the pen of text not sent yet (js/draftmark.js): only in Focus, only while its setting is on, and gone once
// the prompt box is empty.
// Run with: node --test tests/js/draftmark.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { made } from './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state, on, EVENTS } = await import(`${js}store.js`);
const { WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
const { noteDraft, draftMarkHtml } = await import(`${js}draftmark.js`);
const { render } = await import(`${js}sidebar.js`);

const WS = 'w1';
/** @type {any} */ let ws;
/** @type {any} */ let tab;
/** @type {any[]} */ let told = [];
on(EVENTS.draft, (/** @type {any} */ of) => told.push(of));

beforeEach(() => {
  tab = { id: 'chat', wsId: WS, name: 'chat', tags: [], profile: 'pwsh' };
  ws = { id: WS, name: 'one', color: '#58a6ff', cwd: null, focusId: 'chat', view: WORKSPACE_VIEW.focus, root: { kind: 'leaf', tabId: 'chat' } };
  state.tabs.clear();
  state.tabs.set(tab.id, tab);
  state.workspaces = [ws];
  state.activeId = WS;
  state.settings.interface.draftMark = true;
  told = [];
});

test('it shows from the first word until the box is empty, and only those two are news', () => {
  assert.equal(draftMarkHtml(tab), '');
  for (const text of ['f', 'fi', 'fix it']) noteDraft(tab, text);
  assert.match(draftMarkHtml(tab), /draft-mark/);
  assert.equal(told.length, 1);
  noteDraft(tab, '');
  assert.equal(draftMarkHtml(tab), '');
  assert.deepEqual(told, [tab, tab]);
});

test('spaces and empty lines are no text', () => {
  noteDraft(tab, ' \n ');
  assert.equal(draftMarkHtml(tab), '');
});

test('a picture alone shows it, until the picture is gone too', () => {
  noteDraft(tab, '', 1);
  assert.match(draftMarkHtml(tab), /draft-mark/);
  noteDraft(tab, 'fix it', 1);
  noteDraft(tab, '', 1);
  assert.equal(told.length, 1);
  noteDraft(tab, '', 0);
  assert.equal(draftMarkHtml(tab), '');
  assert.deepEqual(told, [tab, tab]);
});

test('the prompt box tells it each time its pictures are drawn', () => {
  const source = readFileSync(new URL(`${js}compact.js`, import.meta.url), 'utf8');
  assert.match(source, /showPictures\(el, isCompact\(tab\).*\r?\n\s+noteBox\(tab, input\);/);
  assert.match(source, /const noteBox = [\s\S]*?shownPictures\(/);
});

test('it is not there in Tiles, nor with its setting off', () => {
  noteDraft(tab, 'fix it');
  ws.view = WORKSPACE_VIEW.tiles;
  assert.equal(draftMarkHtml(tab), '');
  ws.view = WORKSPACE_VIEW.focus;
  state.settings.interface.draftMark = false;
  told = [];
  noteDraft(tab, '');
  noteDraft(tab, 'again');
  assert.deepEqual(told, [], 'nothing is drawn again for it');
  assert.equal(draftMarkHtml(tab), '');
});

test('in the sidebar it is right after the name', () => {
  noteDraft(tab, 'fix it');
  render();
  const list = made.findLast(el => el.tag === 'template' && el.innerHTML.includes('ws-item'))?.innerHTML ?? '';
  assert.match(list, /<span class="name">chat<\/span><span class="draft-mark"/);
});

test('every place that empties or fills the prompt box in code tells it', () => {
  const lines = readFileSync(new URL(`${js}compact.js`, import.meta.url), 'utf8').split(/\r?\n/);
  const sets = lines.flatMap((line, i) => (/\binput\.value = |^\s+(?:takeBoxText|putBackBoxText)\(input/.test(line) ? [i] : []));
  assert.ok(sets.length >= 5);
  for (const i of sets) assert.match(lines.slice(i + 1, i + 4).join('\n'), /noteBox\(tab, input\)|new Event\('input'\)/, `line ${i + 1}`);
});
