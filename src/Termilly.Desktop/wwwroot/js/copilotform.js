// @ts-check
// Copilot's question with choices (its ask_user tool, "Copilot needs information."), read off its screen for the
// Chat's card. Unlike its permission dialogs (compactcard.js copilotMenu) it draws no box and no numbers: rules
// above and below, the question, the field's name and description, then its choices with the pointer on one and
// "Other (type your answer)" last. The arrow keys move the pointer, so each choice gets its place as its key.
// Pure, so the tests can load it on its own.

import { isRule } from './compactcard.js';

/** The form's first line: "Copilot needs information.", or an MCP server's name in Copilot's place. */
const HEAD = /needs information\.$/;
/** The form's keys, under its choices. */
const FOOTER = /↑\/↓\s+select\b.*\benter\s+accept\b/i;
/** A choice row, after the form's margin: the pointer, the tick on the value picked before, or room for them. */
const CHOICE_ROW = /^([❯✓ ]) (\S.*)$/;
const POINTER = '❯';
/** The row where an answer is typed: its label, or the empty box once the pointer is on it. */
const TYPED_ROW = /^(?:Other \(type your answer(?: below)?\)|Other: .*|Type your answer\.\.\.)$/;

/**
 * The question Copilot's form asks with a single list of choices; null for none, or for a form with several fields
 * (left to the terminal). pointer: the key of the row the pointer is on, the typed row's too.
 * @param {string[]} lines the screen's lines, top to bottom
 * @returns {import('./compactcard.js').Menu & { form: true, pointer: string } | null}
 */
export function copilotForm(lines) {
  const footer = lines.findLastIndex(line => FOOTER.test(line));
  const top = footer < 0 ? -1 : lines.findLastIndex((line, i) => i < footer && isRule(line.trim()));
  if (top < 0 || !closedBelow(lines, footer)) return null;
  const rows = lines.slice(top + 1, footer).map(line => line.trimEnd());
  const head = rows.findIndex(row => row.trim());
  if (head < 0 || !HEAD.test(rows[head].trim())) return null;
  const margin = rows[head].length - rows[head].trimStart().length;
  const last = rows.findLastIndex(row => row.trim());
  let first = last;
  while (first > head + 1 && CHOICE_ROW.test(rows[first - 1].slice(margin))) first--;
  const found = rows.slice(first, last + 1).map(row => CHOICE_ROW.exec(row.slice(margin)));
  const above = rows.slice(head + 1, first);
  if (found.some(match => !match) || above.some(row => CHOICE_ROW.test(row.slice(margin)))) return null;
  const marks = found.map(match => /** @type {RegExpExecArray} */ (match));
  const pointed = marks.findIndex(match => match[1] === POINTER);
  if (pointed < 0 || marks.filter(match => match[1] === POINTER).length > 1) return null;
  const all = marks.map((match, i) => ({ key: String(i + 1), label: match[2].trim(), detail: '', picked: i === pointed }));
  const typed = all.find(choice => TYPED_ROW.test(choice.label));
  const [question, ...field] = paragraphs(above);
  if (!question) return null;
  return {
    title: question, context: field.flat(), prompt: field.flat(), choices: all.filter(choice => choice !== typed),
    start: top, form: true, pointer: all[pointed].key, ...(typed ? { typed: typed.key } : {}),
  };
}

/**
 * Whether a rule closes the form under its keys.
 * @param {string[]} lines
 * @param {number} footer
 */
function closedBelow(lines, footer) {
  const next = lines.findIndex((line, i) => i > footer && line.trim());
  return next > footer && isRule(lines[next].trim());
}

/**
 * The rows' paragraphs: the question as one line, then the field's rows (its name, its description).
 * @param {string[]} rows
 * @returns {[string, ...string[][]] | []}
 */
function paragraphs(rows) {
  /** @type {string[][]} */
  const found = [];
  let now = /** @type {string[]} */ ([]);
  for (const row of [...rows, '']) {
    if (row.trim()) now.push(row.trim());
    else if (now.length) {
      found.push(now);
      now = [];
    }
  }
  const [question, ...rest] = found;
  return question ? [question.join(' '), ...rest] : [];
}
