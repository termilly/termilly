// Tests for renaming a workspace in the sidebar (js/workspacerename.js): its name is found in the full list and with one
// workspace at a time (js/sidebarslider.js), where Rename once did nothing.
// Run with: node --test tests/js/workspacerename.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { state } = await import(`${js}store.js`);
const { slidersHtml } = await import(`${js}sidebarslider.js`);
const { workspaceNameIn } = await import(`${js}workspacerename.js`);

const look = { mark: () => '', pane: () => '<rows>' };
state.workspaces.push(...['a', 'b'].map(id => ({ id, name: `ws ${id}`, color: '#58a6ff', cwd: null, focusId: null, root: null })));
state.activeId = 'b';

/** The elements a workspace's name is looked for in, as [class, workspace]. @param {string} id */
function holders(id) {
  let asked = '';
  workspaceNameIn(/** @type {any} */ ({ querySelector: (/** @type {string} */ q) => { asked = q; return null; } }), id);
  return [...asked.matchAll(/\.([\w-]+)\[data-ws="([^"]+)"\] \.ws-name/g)].map(m => [m[1], m[2]]);
}

/** Whether some HTML has a workspace's name where the rename looks for it. @param {string} html @param {string} id */
const found = (html, id) => holders(id).some(([name, ws]) => new RegExp(`<button class="${name}"[^>]*data-ws="${ws}"[^>]*>(?:(?!</button>)[\\s\\S])*class="ws-name"`).test(html));

test('a workspace’s row in the full list has the name to rename', () => {
  assert.ok(holders('b').some(([name, ws]) => name === 'ws-row' && ws === 'b'));
});

test('with one workspace at a time, the open one’s name is found, another one’s isn’t', () => {
  const html = slidersHtml(look);
  assert.ok(found(html, 'b'));
  assert.ok(!found(html, 'a'), 'it opens first (js/sidebar.js)');
});

test('with Show only on, a workspace’s heading has the name to rename', () => {
  state.sidebar.filter = { show: 'needs', kind: 'any' };
  try {
    assert.ok(found(slidersHtml(look), 'a'));
  } finally {
    state.sidebar.filter = undefined;
  }
});
