// The widgets round a chat move between panes (js/besideowner.js).
// Run with: node --test tests/js/besideowner.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { standings } = await import('../../src/Termilly.Desktop/wwwroot/js/besideowner.js');

test('one set stands in a pane, and one that left it is not taken off its new place', () => {
  const off = [], stand = standings(widgets => off.push(widgets.name));
  const [parents, own, a, b] = [{ name: 'parent', pane: null }, { name: 'own', pane: null }, {}, {}];
  assert.equal(stand(parents, a), true);
  assert.equal(stand(parents, a), false);
  stand(parents, b);
  stand(own, a);
  assert.deepEqual(off, []);
  stand(own, b);
  assert.deepEqual([off, parents.pane], [['parent'], null]);
});
