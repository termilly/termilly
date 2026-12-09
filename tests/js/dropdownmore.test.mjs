// Tests for a dropdown's extra rows (js/popups.js dropdown's `more`): actions after its options, under a line, that act
// without changing what's picked. Run with: node --test tests/js/dropdownmore.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { dropdownItems, SEPARATOR } = await import('../../src/Termilly.Desktop/wwwroot/js/popups.js');

/** A <select> with these options, the first picked: enough of one for its menu. @param {string[]} names */
function selectOf(names) {
  const options = names.map(name => ({ value: name, textContent: name }));
  /** @type {any} */
  const select = {
    value: names[0], changes: 0,
    querySelector: (/** @type {string} */ sel) => (sel === 'option' ? options[0] ?? null : null), querySelectorAll: () => options,
    dispatchEvent: () => { select.changes++; },
  };
  return select;
}

const shape = items => items.map(item => (item === SEPARATOR ? '-' : `${item.picked ? '*' : ''}${item.label}`));

test('the extra rows come after the options, under a line, and act without picking anything', () => {
  const select = selectOf(['Full team', 'Test team']);
  let managed = 0;
  const items = dropdownItems(select, [{ label: 'Manage teams', action: () => { managed++; } }]);
  assert.deepEqual(shape(items), ['*Full team', 'Test team', '-', 'Manage teams']);
  items.at(-1).action();
  assert.equal(managed, 1);
  assert.equal(select.value, 'Full team');
  assert.equal(select.changes, 0);
});

test('without extra rows a dropdown shows its options alone, and picking one changes the select', () => {
  const select = selectOf(['Full team', 'Test team']);
  const items = dropdownItems(select);
  assert.deepEqual(shape(items), ['*Full team', 'Test team']);
  items[1].action();
  assert.equal(select.value, 'Test team');
  assert.equal(select.changes, 1);
});
