// @ts-check
// A Copilot dialog too tall for its box, read whole: Copilot shows a part of what it asks and a line saying how much is
// above and below ("↓ 3 more lines below · pgdn/space to view before approving"), and takes no answer until the rest
// was paged through. The Chat pages it down and keeps what each page showed, so its card says all of it. Pure, so the
// tests can load it on its own.

/**
 * Copilot's line about what's out of sight: "↓ 3 more lines below · pgdn/space to scroll", "↑ 2 above · ↓ 1 more line
 * below · pgup/pgdn to scroll", "↑ 5 lines above · pgup to scroll up".
 */
const UNSEEN = /^(?:\S\s+)?\d+ (?:lines? above|above|more lines? below)\b.*\bto (?:scroll(?: up)?|view before approving)$/;
const ABOVE = /\d+ (?:lines? )?above\b/;
const BELOW = /\d+ more lines? below\b/;

/** A dialog is paged down at most this often: one that never reaches its end is left as far as it was read. */
export const MAX_PAGES = 50;

/**
 * What a dialog's rows say of its part in sight: the rows that scroll, the ones under them that stay (the question),
 * and whether more is above or below. Null for a dialog shown whole.
 * @param {string[]} context the dialog's rows between its title and its choices
 * @returns {{ body: string[], tail: string[], above: boolean, below: boolean } | null}
 */
export function pageOf(context) {
  const at = context.findIndex(row => UNSEEN.test(row));
  if (at < 0) return null;
  return { body: context.slice(0, at), tail: context.slice(at + 1), above: ABOVE.test(context[at]), below: BELOW.test(context[at]) };
}

/**
 * What was read of a dialog so far.
 * @typedef {{ asks: string, body: string[], tail: string[], more: boolean, ended: boolean, pages: number }} Collected
 * asks: which dialog it is (its title and choices); more: whether to page down again; ended: its end was seen
 */

/** @param {string[]} rows @param {string[]} part */
const startsWith = (rows, part) => part.length <= rows.length && part.every((row, i) => rows[i] === row);

/** @param {string[]} rows @param {string[]} part */
function holds(rows, part) {
  for (let from = 0; from + part.length <= rows.length; from++) {
    if (part.every((row, i) => rows[from + i] === row)) return true;
  }
  return false;
}

/**
 * The rows with a page that follows them added: without the rows both have (the page's start that the rows end with).
 * @param {string[]} rows
 * @param {string[]} page
 */
function joined(rows, page) {
  for (let shared = Math.min(rows.length, page.length); shared > 0; shared--) {
    if (page.slice(0, shared).every((row, i) => rows[rows.length - shared + i] === row)) return [...rows, ...page.slice(shared)];
  }
  return [...rows, ...page];
}

/**
 * Which dialog it is, whatever part of it shows: its title and choices.
 * @param {{ title: string, choices: { key: string, label: string }[] }} menu
 */
const asksOf = menu => JSON.stringify([menu.title, menu.choices.map(c => [c.key, c.label])]);

/** A permission's first choice: Copilot's say Yes there (a list to pick from, or its own question, doesn't). */
const YES = /^Yes\b/;

/**
 * Whether a dialog asks a permission: Yes is its first choice. Its question with choices (a form) never does.
 * @param {{ choices: { label: string }[], form?: boolean }} menu
 */
export const asksYes = menu => !menu.form && YES.test(menu.choices[0]?.label ?? '');

/**
 * What tells one dialog from the next: all it says, or for one too tall to show whole its title and choices alone,
 * as what it says changes with each page.
 * @param {{ title: string, context: string[], choices: { key: string, label: string }[] }} menu
 */
export const dialogId = menu => (pageOf(menu.context) ? asksOf(menu) : JSON.stringify([asksOf(menu), menu.context]));

/**
 * What's read of the dialog on the screen, given what was read before: the same dialog a page further down adds its
 * rows; another dialog (other title or choices, or one at its top that doesn't start as the kept one does) starts over.
 * Null for a dialog shown whole.
 * @param {Collected | null} kept
 * @param {{ title: string, context: string[], choices: { key: string, label: string }[] }} menu
 * @returns {Collected | null}
 */
export function collect(kept, menu) {
  const page = pageOf(menu.context);
  if (!page) return null;
  const asks = asksOf(menu);
  const same = !!kept && kept.asks === asks && (page.above || startsWith(kept.body, page.body));
  if (!kept || !same) return { asks, body: page.body, tail: page.tail, more: page.below, ended: !page.below, pages: 0 };
  const body = holds(kept.body, page.body) ? kept.body : joined(kept.body, page.body);
  const ended = kept.ended || !page.below;
  // Once its end was seen it's left where the user scrolls it.
  return { ...kept, body, tail: page.tail, ended, more: !ended && page.below && kept.pages < MAX_PAGES };
}

/** The same, after a page down was typed. @param {Collected} kept @returns {Collected} */
export const paged = kept => ({ ...kept, pages: kept.pages + 1 });

/**
 * The dialog as its card shows it: all that was read of it, then the question under it.
 * @template {{ context: string[], prompt?: string[] }} M
 * @param {Collected | null} kept
 * @param {M} menu the dialog on the screen
 * @returns {M}
 */
export function wholeDialog(kept, menu) {
  if (!kept) return menu;
  const context = [...kept.body, ...kept.tail];
  return { ...menu, context, prompt: context };
}
