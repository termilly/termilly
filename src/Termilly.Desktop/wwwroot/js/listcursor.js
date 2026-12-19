// @ts-check
// Moving the picked row of a drawn list (the snippets list's, Discovered's) with Up and Down and the pointer: only the
// rows' marks change, so the list isn't drawn again and the popover isn't placed again on every key (that made it flash).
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

/**
 * Lets a list with a find box be walked: Up and Down in the box pick the row before or after, Enter acts on the picked
 * one, and the pointer over a row (its data-i) picks it.
 * @param {{ input: HTMLElement, list: HTMLElement, row: string, cursor: () => number, count: () => number,
 *   pick: (i: number) => void, enter: (i: number, e: KeyboardEvent) => void }} parts
 */
export function walkList({ input, list, row, cursor, count, pick, enter }) {
  input.addEventListener('keydown', e => {
    const next = cursorAfterKey(cursor(), count(), e.key);
    if (next !== null) {
      e.preventDefault();
      pick(next);
    } else if (e.key === 'Enter' && !e.isComposing) {
      // Not while an input method is putting a word together: that Enter is the word's.
      e.preventDefault();
      enter(cursor(), e);
    }
  });
  list.addEventListener('mousemove', e => {
    const target = /** @type {Node | null} */ (e.target);
    const el = /** @type {HTMLElement | null} */ ((target instanceof Element ? target : target?.parentElement)?.closest(row) ?? null);
    if (el && Number(el.dataset.i) !== cursor()) pick(Number(el.dataset.i));
  });
}
