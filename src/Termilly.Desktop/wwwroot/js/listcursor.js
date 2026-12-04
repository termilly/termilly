// @ts-check
// Moving the picked row of a drawn list (the snippets list's) with Up and Down: only the rows' marks change, so the
// list isn't drawn again and the popover isn't placed again on every key (that made the list flash).
// No imports, so the tests can load it on its own.

const STEP = Object.freeze({ ArrowDown: 1, ArrowUp: -1 });

/**
 * Where Up or Down moves the picked row of `count`, kept inside the list; null for any other key.
 * @param {number} cursor
 * @param {number} count
 * @param {string} key
 * @returns {number | null}
 */
export function cursorAfterKey(cursor, count, key) {
  const step = STEP[/** @type {keyof typeof STEP} */ (key)];
  if (!step) return null;
  return Math.max(0, Math.min(count - 1, cursor + step));
}

/**
 * Marks the row at `index` (its data-i) as the picked one, unmarks the rest, and scrolls it into view.
 * @param {Iterable<{ dataset: DOMStringMap, classList: DOMTokenList, scrollIntoView: (o: ScrollIntoViewOptions) => void }>} rows
 * @param {number} index
 * @param {string} mark the picked row's class
 */
export function markRow(rows, index, mark) {
  for (const row of rows) {
    const picked = Number(row.dataset.i) === index;
    row.classList.toggle(mark, picked);
    if (picked) row.scrollIntoView({ block: 'nearest' });
  }
}
