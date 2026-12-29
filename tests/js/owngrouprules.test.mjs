// @ts-check
// Tests for the rules of the user's own sidebar groups (src/Termilly.Desktop/wwwroot/js/owngrouprules.js).
// Run with: node --test tests/js/owngrouprules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanedOwn, editedByHand, shortLink, itemName, withItem, hasRoom, groupsGuide, nameError, LINK, LIMIT } from '../../src/Termilly.Desktop/wwwroot/js/owngrouprules.js';
import { allByWorkspace, withAllByWorkspace, cleanedGroups, groupsToDraw, withMoved, withShown, GROUP, GROUP_ORDER } from '../../src/Termilly.Desktop/wwwroot/js/sidebargrouprules.js';

const web = (/** @type {string} */ to) => ({ kind: LINK.web, to });
const group = (/** @type {object} */ more = {}) => ({ id: 'own:1', name: 'Mockups', tell: 'when finished, add it', asks: false, items: [], ...more });
const as = (/** @type {string} */ id, at = 1) => ({ id, at, fresh: true });

test('an address is shown short: no computer, a path’s last two parts, a name', () => {
  assert.equal(shortLink(web('http://192.168.0.108:8790/mockups/checkout/')), 'mockups/checkout');
  assert.equal(shortLink(web('http://localhost:3000/cart')), 'cart');
  assert.equal(shortLink(web('https://example.com/')), 'example.com');
  assert.equal(shortLink(web('https://example.org/github.com/company/')), 'example.org/github.com/company', 'another site is named');
  assert.equal(shortLink(web('http://10.evil.com/a')), '10.evil.com/a');
  assert.equal(shortLink({ kind: LINK.file, to: 'D:\\site\\reports\\slow.md' }), 'reports/slow.md');
  assert.equal(shortLink({ kind: LINK.folder, to: '/home/me/site/src/' }), 'site/src');
  assert.equal(shortLink({ kind: LINK.terminal, to: 't1', name: 'Dev server' }), 'Dev server');
});

test('a row without a title goes by its text’s first line, then its link', () => {
  assert.equal(itemName({ title: '', text: 'One\nTwo', links: [] }), 'One');
  assert.equal(itemName({ title: '', text: '', links: [web('http://x/mockups/a')] }), 'mockups/a');
});

test('the same first link updates its item: it moves up, new again, and keeps what isn’t given', () => {
  const first = withItem(group(), { title: 'One', text: 'More', links: [web('http://x/a')] }, as('i1')).group;
  const second = withItem(first, { title: 'Other', text: '', links: [web('http://x/b')] }, as('i2')).group;
  const { group: now, updated } = withItem(second, { title: 'One again', text: '', links: [web('http://x/a')] }, as('i3', 9));
  assert.equal(updated, true);
  assert.deepEqual(now.items.map(i => [i.id, i.title, i.text, i.at]), [['i1', 'One again', 'More', 9], ['i2', 'Other', '', 1]]);
});

test('a text the user changed stays when an agent updates its item', () => {
  const items = [{ id: 'i1', title: 'One', text: 'Mine', edited: true, at: 1, fresh: false, links: [web('http://x/a')] }];
  const { item } = withItem(group({ items }), { title: 'Two', text: 'Theirs', links: [web('http://x/a')] }, as('i2', 5));
  assert.deepEqual([item.title, item.text, item.edited], ['Two', 'Mine', true]);
});

test('items without a link never replace each other', () => {
  const one = withItem(group(), { title: 'Same', text: '', links: [] }, as('i1')).group;
  assert.equal(withItem(one, { title: 'Same', text: '', links: [] }, as('i2')).group.items.length, 2);
});

test('a full group takes only an update', () => {
  const items = Array.from({ length: LIMIT.items }, (_, i) => ({ id: `i${i}`, title: 'x', text: '', at: 1, fresh: false, links: [web(`http://x/${i}`)] }));
  assert.equal(hasRoom(group({ items }), { title: 'New', text: '', links: [] }), false);
  assert.equal(hasRoom(group({ items }), { title: 'New', text: '', links: [web('http://x/5')] }), true);
});

test('agents get the user’s words, and only the name of a group they add to when asked', () => {
  assert.equal(groupsGuide([]), '');
  const text = groupsGuide([group(), group({ id: 'own:2', name: 'Ideas', tell: 'the idea in one sentence', asks: true }), group({ id: 'own:3', name: 'Empty', tell: ' ' })]);
  assert.match(text, /“Mockups”:\nwhen finished, add it/);
  assert.match(text, /Only when the user asks for it: “Ideas”, “Empty”/);
  assert.doesNotMatch(text, /the idea in one sentence/);
});

test('a group is edited by hand unless it was saved as not', () => {
  const [open, closed] = cleanedOwn([group(), group({ id: 'own:2', name: 'Reports', byHand: false })]);
  assert.deepEqual([editedByHand(open), editedByHand(closed)], [true, false]);
});

test('what was saved wrong is left out', () => {
  assert.deepEqual(cleanedOwn('x'), []);
  const [only, ...more] = cleanedOwn([null, { id: 'waiting', name: 'Not own' }, { id: 'own:1', name: 'Mine', items: [{ id: 'i1', links: [{ kind: 'exe', to: 'x' }, web('http://x/a')] }, {}] }]);
  assert.equal(more.length, 0);
  assert.deepEqual(only.items.map(i => i.links.length), [1]);
});

test('a group’s name is needed, and its own', () => {
  assert.ok(nameError([], '  '));
  assert.ok(nameError([group()], 'mockups '));
  assert.equal(nameError([group()], 'Ideas'), null);
});

test('own groups are placed, shown and moved with the others; a deleted one goes', () => {
  const now = withShown(cleanedGroups(null, ['own:1']), 'own:1');
  assert.deepEqual(now.order, [...GROUP_ORDER, 'own:1']);
  const moved = withMoved(now, 'own:1', GROUP.waiting);
  assert.equal(moved.order[0], 'own:1');
  assert.equal(cleanedGroups(moved, ['own:1']).order[0], 'own:1');
  assert.deepEqual(groupsToDraw(moved, () => 0).map(g => g.id), ['own:1'], 'it shows while empty, the others hide');
  assert.ok(!cleanedGroups(moved, []).order.includes('own:1'));
  assert.ok(!cleanedGroups(moved, []).shown.includes('own:1'));
});

test('Group all by workspace is about the groups that can be: own ones have no workspaces', () => {
  const all = withAllByWorkspace(cleanedGroups(null));
  const withOwn = withShown(cleanedGroups(all, ['own:1']), 'own:1');
  assert.equal(allByWorkspace(withOwn), true);
  assert.deepEqual(withAllByWorkspace(withOwn).byWorkspace, []);
});
