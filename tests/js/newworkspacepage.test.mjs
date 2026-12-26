// New workspace's page (src/Termilly.Desktop/wwwroot/js/newworkspacepage.js): every choice in order with its own label,
// its row in the sidebar while a workspace is being set up, and one page at a time in front of the terminals.
// Run with: node --test tests/js/newworkspacepage.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { formHtml, newWorkspaceDraftHtml } = await import(`${js}newworkspacepage.js`);
const { viewHtml, newForm } = await import(`${js}newworkspaceform.js`);
const { createWorkspace, START_WITH } = await import(`${js}workspaces.js`);
const { isFocusView, WORKSPACE_VIEW } = await import(`${js}workspaceview.js`);
const { setFront, takeAway, isCovered } = await import(`${js}panes.js`);

state.profiles = [{ id: 'pwsh', name: 'PowerShell', icon: 'pwsh' }];
state.settings.shells.defaultProfile = 'pwsh';

test('the page asks everything in order, each row with its label', () => {
  const html = formHtml('#8b7bff');
  const labels = ['Name', 'From', 'Start folder', 'Repository', 'Clone into', 'Depth', 'Agents work in', 'Worktrees start from', 'Start with', 'View', 'Colour'];
  const found = [...html.matchAll(/class="dialog-field[^>]*>([A-Z][a-z ]+)/g)].map(m => m[1].trim());
  assert.deepEqual(found, labels);
  assert.match(html, /data-ok>Create workspace</);
});

test('a new workspace starts in Tiles unless Focus is picked', () => {
  assert.equal(newForm(START_WITH.tab).view, WORKSPACE_VIEW.tiles);
  assert.match(viewHtml(), /<button class="on" data-value="tiles"[^>]*>Tiles<\/button><button data-value="focus"[^>]*>Focus</);
  const made = view => createWorkspace({ startWith: START_WITH.empty, view });
  assert.equal(isFocusView(made(WORKSPACE_VIEW.focus)), true);
  assert.equal('view' in made(WORKSPACE_VIEW.tiles), false, 'Tiles is saved as before: as nothing');
  assert.equal('view' in made(undefined), false);
});

test('the sidebar has its row only while a workspace is being set up, marked while its page is in front', () => {
  state.newWorkspace = null;
  assert.equal(newWorkspaceDraftHtml(), '');
  state.newWorkspace = { front: true };
  assert.match(newWorkspaceDraftHtml(), /class="ws-row nw-row active"[^]*New workspace/);
  state.newWorkspace = { front: false };
  assert.match(newWorkspaceDraftHtml(), /class="ws-row nw-row"/);
  state.newWorkspace = null;
});

test('a page put in front makes the one there leave; the same page again stays', () => {
  const left = [];
  const page = name => ({ focus() {}, leave() { left.push(name); setFront(null); } });
  const one = page('one'), two = page('two');
  setFront(one);
  setFront(one);
  assert.deepEqual(left, []);
  setFront(two);
  assert.deepEqual(left, ['one']);
  takeAway(one);
  assert.equal(isCovered(), true, 'a page no longer in front takes nothing away');
  takeAway(two);
  assert.equal(isCovered(), false);
});
