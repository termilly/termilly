// @ts-check
// A Markdown page's formatting tools in the Notepad (js/notepad.js), in the Markdown toolbar under the page's
// own: the heading buttons (H1 to H4) and the formatting buttons; when the row runs out of room the
// buttons at their end go into More. Its keys: Ctrl+B, Ctrl+I and Ctrl+K, and Enter carrying a list on. The edits are typed into the text box, so its Undo takes each back. In the
// Rich view (js/notepadrich.js) the same commands run on the page's Markdown at the places its selection maps to.

import { wordsOnLines } from './richtext.js';
import { applyCommand, setHeading, headingLevelOf, headingPicked, continueList, changeOf, MD_COMMAND, HEADING_LEVELS, PARAGRAPH } from './markdownedit.js';
import { showMenu, SEPARATOR } from './popups.js';
import { typeInto } from './dom.js';
import { activeCommands } from './markdownactive.js';

/** @typedef {import('./markdownedit.js').MdCommand} MdCommand */
/** @typedef {import('./markdownedit.js').Edit} Edit */
/** The page's text and where the selection is in it. @typedef {{ text: string, start: number, end: number }} Selected */
/**
 * What the commands edit: the text box, or the Rich view. `selected` and `apply` read and change the Markdown,
 * `headingLevel` is the selection's for the heading buttons, and `link` (the Rich view's) asks for an address itself.
 * With `lineWise` (the Rich view, whose selection can't see list markers) marks over several lines go on each line's
 * words.
 * @typedef {{ el: HTMLElement, selected: () => Selected | null, apply: (edit: Edit) => void, headingLevel: () => number,
 *   link?: () => void, lineWise?: boolean }} EditTarget
 */

/**
 * An icon drawn pixel by pixel on the 16px grid (set B, research/mockups/notepad-md-icons): each row's run of pixels a
 * 1px stroke on the half pixel, its ends square so none spills into the next pixel; `faint` the dimmed pixels.
 * @param {string} on @param {string} [faint]
 */
const pixels = (on, faint) => `<svg viewBox="0 0 16 16"><path stroke-linecap="butt" d="${on}"/>`
  + (faint ? `<path stroke-linecap="butt" opacity=".3" d="${faint}"/>` : '') + '</svg>';

/** The row's icons, set B of the mockups: letters for the marks, lines for the blocks. */
const FORMAT_ICONS = Object.freeze({
  bold: pixels('M5 4.5h5M5 5.5h2M9 5.5h2M5 6.5h2M9 6.5h2M5 7.5h5M5 8.5h2M9 8.5h2M5 9.5h2M9 9.5h2M5 10.5h2M9 10.5h2M5 11.5h5'),
  italic: pixels('M7 4.5h3M8 5.5h1M8 6.5h1M7 7.5h1M6 8.5h1M6 9.5h1M5 10.5h3'),
  strike: pixels('M6 4.5h3M5 5.5h1M9 5.5h1M5 6.5h1M3 7.5h10M9 8.5h1M5 9.5h1M9 9.5h1M6 10.5h3'),
  code: pixels('M4 4.5h1M8 4.5h1M10 4.5h1M3 5.5h1M8 5.5h1M11 5.5h1M2 6.5h1M7 6.5h1M12 6.5h1M1 7.5h1M7 7.5h1M13 7.5h1M2 8.5h1M7 8.5h1M12 8.5h1M3 9.5h1M6 9.5h1M11 9.5h1M4 10.5h1M6 10.5h1M10 10.5h1'),
  link: pixels('M2 4.5h4M10 4.5h4M1 5.5h1M14 5.5h1M1 6.5h1M14 6.5h1M1 7.5h1M5 7.5h6M14 7.5h1M1 8.5h1M14 8.5h1M1 9.5h1M14 9.5h1M2 10.5h4M10 10.5h4'),
  bullets: pixels('M2 3.5h2M6 3.5h8M2 4.5h2M2 7.5h2M6 7.5h8M2 8.5h2M2 11.5h2M6 11.5h8M2 12.5h2'),
  numbered: pixels('M2 2.5h1M1 3.5h2M2 4.5h1M6 4.5h8M2 5.5h1M1 6.5h3M1 9.5h2M3 10.5h1M2 11.5h1M6 11.5h8M1 12.5h1M1 13.5h3'),
  tasks: pixels('M1 2.5h5M1 3.5h1M4 3.5h2M1 4.5h2M5 4.5h1M8 4.5h7M1 5.5h1M3 5.5h1M5 5.5h1M1 6.5h5M1 9.5h5M1 10.5h1M5 10.5h1M1 11.5h1M5 11.5h1M8 11.5h7M1 12.5h1M5 12.5h1M1 13.5h5'),
  quote: pixels('M2 2.5h2M2 3.5h2M2 4.5h2M6 4.5h8M2 5.5h2M2 6.5h2M2 7.5h2M2 8.5h2M6 8.5h8M2 9.5h2M2 10.5h2M2 11.5h2M2 12.5h2M6 12.5h5M2 13.5h2'),
  codeBlock: pixels('M1 2.5h14M1 3.5h1M14 3.5h1M1 4.5h1M14 4.5h1M1 5.5h1M14 5.5h1M1 6.5h1M4 6.5h1M14 6.5h1M1 7.5h1M5 7.5h1M14 7.5h1M1 8.5h1M4 8.5h1M14 8.5h1M1 9.5h1M7 9.5h4M14 9.5h1M1 10.5h1M14 10.5h1M1 11.5h1M14 11.5h1M1 12.5h1M14 12.5h1M1 13.5h14'),
  table: pixels('M1 2.5h14M1 3.5h1M6 3.5h1M10 3.5h1M14 3.5h1M1 4.5h1M6 4.5h1M10 4.5h1M14 4.5h1M1 5.5h1M6 5.5h1M10 5.5h1M14 5.5h1M1 6.5h14M1 7.5h1M6 7.5h1M10 7.5h1M14 7.5h1M1 8.5h1M6 8.5h1M10 8.5h1M14 8.5h1M1 9.5h1M6 9.5h1M10 9.5h1M14 9.5h1M1 10.5h14M1 11.5h1M6 11.5h1M10 11.5h1M14 11.5h1M1 12.5h1M6 12.5h1M10 12.5h1M14 12.5h1M1 13.5h14'),
  rule: pixels('M1 8.5h14', 'M4 4.5h8M4 12.5h8'),
  more: pixels('M3 7.5h2M7 7.5h2M11 7.5h2M3 8.5h2M7 8.5h2M11 8.5h2'),
});

/** The heading buttons' icons: an H and the level's number (Heading 1 first). */
const HEADING_ICONS = Object.freeze([
  pixels('M3 4.5h1M7 4.5h1M3 5.5h1M7 5.5h1M3 6.5h1M7 6.5h1M10 6.5h1M3 7.5h5M9 7.5h2M3 8.5h1M7 8.5h1M10 8.5h1M3 9.5h1M7 9.5h1M10 9.5h1M3 10.5h1M7 10.5h1M9 10.5h3'),
  pixels('M3 4.5h1M7 4.5h1M3 5.5h1M7 5.5h1M3 6.5h1M7 6.5h1M9 6.5h2M3 7.5h5M11 7.5h1M3 8.5h1M7 8.5h1M10 8.5h1M3 9.5h1M7 9.5h1M9 9.5h1M3 10.5h1M7 10.5h1M9 10.5h3'),
  pixels('M3 4.5h1M7 4.5h1M3 5.5h1M7 5.5h1M3 6.5h1M7 6.5h1M9 6.5h2M3 7.5h5M11 7.5h1M3 8.5h1M7 8.5h1M10 8.5h1M3 9.5h1M7 9.5h1M11 9.5h1M3 10.5h1M7 10.5h1M9 10.5h2'),
  pixels('M3 4.5h1M7 4.5h1M3 5.5h1M7 5.5h1M3 6.5h1M7 6.5h1M9 6.5h1M11 6.5h1M3 7.5h5M9 7.5h1M11 7.5h1M3 8.5h1M7 8.5h1M9 8.5h3M3 9.5h1M7 9.5h1M11 9.5h1M3 10.5h1M7 10.5h1M11 10.5h1'),
]);
/** @param {number} level */
const headingIcon = level => HEADING_ICONS[level - 1];

/** The Rich view's own bold, italic and strikethrough keys (Cmd+B on a Mac), run as the row's commands. */
const FORMAT_INPUTS = Object.freeze({ formatBold: MD_COMMAND.bold, formatItalic: MD_COMMAND.italic, formatStrikeThrough: MD_COMMAND.strike });
/** The keys with Ctrl that run a command (their codes: the key's place, whatever the layout types there). */
const FORMAT_KEYS = Object.freeze({ KeyB: MD_COMMAND.bold, KeyI: MD_COMMAND.italic, KeyK: MD_COMMAND.link });
const KEYS_OF = Object.freeze({ bold: 'Ctrl+B', italic: 'Ctrl+I', link: 'Ctrl+K' });
const ENTER = 'Enter';

/**
 * The row's buttons in order, by group (a line between groups): [command, name].
 * @type {ReadonlyArray<ReadonlyArray<readonly [MdCommand, string]>>}
 */
const GROUPS = Object.freeze([
  [[MD_COMMAND.bold, 'Bold'], [MD_COMMAND.italic, 'Italic'], [MD_COMMAND.strike, 'Strikethrough'], [MD_COMMAND.code, 'Inline code']],
  [[MD_COMMAND.link, 'Link']],
  [[MD_COMMAND.bullets, 'Bulleted list'], [MD_COMMAND.numbered, 'Numbered list'], [MD_COMMAND.tasks, 'Task list']],
  [[MD_COMMAND.quote, 'Quote'], [MD_COMMAND.codeBlock, 'Code block'], [MD_COMMAND.table, 'Table'], [MD_COMMAND.rule, 'Horizontal rule']],
]);
/** @param {number} level */
const headingName = level => `Heading ${level}`;
/** The row's own markup hooks. */
const ROW_CLASS = 'np-format';
const SEP_CLASS = 'np-sep';
const MORE = 'more';
/** The row's buttons: the formatting ones (More too) and the heading ones. */
const BUTTONS = 'button[data-md], button[data-heading]';

/** The commands that put something in (not a format the caret can be in): their buttons never show pressed. */
const INSERTS = new Set(/** @type {MdCommand[]} */ ([MD_COMMAND.table, MD_COMMAND.rule]));
/** @param {MdCommand} command */
const pressable = command => (INSERTS.has(command) ? '' : ' np-toggle" aria-pressed="false');

/** @param {string} command @param {string} name */
const titleOf = (command, name) => (command in KEYS_OF ? `${name} (${KEYS_OF[/** @type {keyof typeof KEYS_OF} */ (command)]})` : name);

/** The row's markup: the heading buttons, the buttons in their groups, More (shown when some don't fit). */
function rowHtml() {
  const groups = GROUPS.map(group => group.map(([command, name]) =>
    `<button class="pane-btn${pressable(command)}" data-md="${command}" title="${titleOf(command, name)}" aria-label="${name}">${FORMAT_ICONS[command]}</button>`).join(''));
  return HEADING_LEVELS.map(level => `<button class="pane-btn np-toggle" data-heading="${level}" title="${headingName(level)}"`
    + ` aria-label="${headingName(level)}" aria-pressed="false">${headingIcon(level)}</button>`).join('')
    + `<span class="${SEP_CLASS}"></span>`
    + groups.join(`<span class="${SEP_CLASS}"></span>`)
    + `<button class="pane-btn" data-md="${MORE}" title="More" aria-label="More" hidden>${FORMAT_ICONS.more}</button>`;
}

/**
 * Types an edit into the text box: only the part that changed, so Undo takes the command back in one step and the box's
 * input event fires as for typing; then the edit's selection.
 * @param {HTMLTextAreaElement} area
 * @param {Edit} edit
 */
export function typeEdit(area, edit) {
  const { from, to, insert } = changeOf(area.value, edit.text);
  area.focus();
  if (from !== to || insert) {
    area.setSelectionRange(from, to);
    if (insert) typeInto(area, insert);
    else area.ownerDocument.execCommand('delete');
    // Where the command can't type (no editing commands), the text is set straight, without Undo.
    if (area.value !== edit.text) {
      area.setRangeText(insert, from, to);
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  area.setSelectionRange(edit.selectionStart, edit.selectionEnd);
}

/**
 * What a key in the text box types on a Markdown page: Ctrl+B, Ctrl+I or Ctrl+K their command, Enter in a list the next
 * item. Null for every other key, left to the box.
 * @param {KeyboardEvent} e
 * @param {HTMLTextAreaElement} area
 * @returns {Edit | null}
 */
function keyEdit(e, area) {
  if (e.altKey || e.metaKey || e.shiftKey || e.isComposing) return null;
  const { value, selectionStart: start, selectionEnd: end } = area;
  if (e.ctrlKey) {
    const command = FORMAT_KEYS[/** @type {keyof typeof FORMAT_KEYS} */ (e.code)];
    return command ? applyCommand(value, start, end, command) : null;
  }
  return e.key === ENTER ? continueList(value, start, end) : null;
}

/**
 * The text box as what the commands edit.
 * @param {HTMLTextAreaElement} area
 * @returns {EditTarget}
 */
export const textTarget = area => ({
  el: area,
  selected: () => ({ text: area.value, start: area.selectionStart, end: area.selectionEnd }),
  apply: edit => typeEdit(area, edit),
  headingLevel: () => headingLevelOf(area.value, area.selectionStart, area.selectionEnd),
});

/**
 * Runs a command on what it edits; Link in the Rich view asks for its address.
 * @param {EditTarget} target @param {MdCommand} command
 */
export function runOn(target, command) {
  if (command === MD_COMMAND.link && target.link) return target.link();
  const sel = target.selected();
  if (!sel) return;
  const overLines = sel.text.slice(sel.start, sel.end).includes('\n');
  target.apply(target.lineWise && overLines && INLINE_COMMANDS.has(command) ? onEachLine(sel, command) : applyCommand(sel.text, sel.start, sel.end, command));
}

/** The commands that mark words within a line. */
const INLINE_COMMANDS = new Set(/** @type {MdCommand[]} */ ([MD_COMMAND.bold, MD_COMMAND.italic, MD_COMMAND.strike, MD_COMMAND.code]));

/**
 * A mark put on each line of a selection, within the line's words: past a list item's marker or a quote's marks, which
 * the Rich view's selection takes in when it runs from one item to the next.
 * @param {Selected} sel @param {MdCommand} command
 * @returns {Edit}
 */
function onEachLine(sel, command) {
  let { text, end } = sel;
  for (const { from, to } of wordsOnLines(sel.text, sel.start, sel.end)) {
    const edit = applyCommand(text, from, to, command);
    end += edit.text.length - text.length;
    text = edit.text;
  }
  return { text, selectionStart: sel.start, selectionEnd: end };
}

/**
 * A heading button's level set on the selection's lines, or taken off when they already are that level.
 * @param {EditTarget} target @param {number} level
 */
function headingTo(target, level) {
  const sel = target.selected();
  if (sel) target.apply(setHeading(sel.text, sel.start, sel.end, headingPicked(target.headingLevel(), level)));
}

/**
 * The Rich view's keys: Ctrl+B, Ctrl+I and Ctrl+K run their commands (Enter is the view's own), and its own
 * formatting input (Cmd+B) runs the row's command instead.
 * @param {EditTarget} rich @param {() => boolean} on @param {(command: MdCommand) => void} run
 */
function richKeys(rich, on, run) {
  rich.el.addEventListener('keydown', e => {
    const command = FORMAT_KEYS[/** @type {keyof typeof FORMAT_KEYS} */ (e.code)];
    if (!on() || !command || !e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    run(command);
  });
  rich.el.addEventListener('beforeinput', e => {
    const command = FORMAT_INPUTS[/** @type {keyof typeof FORMAT_INPUTS} */ (e.inputType)];
    if (!on() || !command) return;
    e.preventDefault();
    run(command);
  });
}

/**
 * The row's overflow: `fit` shows every button that fits, hiding the rest from the end, and More then; `open` shows
 * the hidden ones in More's menu.
 * @param {HTMLElement} row
 * @param {HTMLElement[]} tools the buttons and lines that can go into More, in order
 * @param {HTMLElement} more
 * @param {(command: MdCommand) => void} run
 */
function overflow(row, tools, more, run) {
  const tooWide = () => row.scrollWidth > row.clientWidth;
  return {
    fit() {
      if (row.hidden) return;
      for (const el of tools) el.hidden = false;
      // Measured without More: it shows only when the whole row doesn't fit.
      more.hidden = true;
      more.hidden = !tooWide();
      for (let i = tools.length - 1; i >= 0 && tooWide(); i--) tools[i].hidden = true;
      // No line left hanging at the end of what shows.
      for (let i = tools.length - 1; i >= 0 && (tools[i].hidden || tools[i].classList.contains(SEP_CLASS)); i--) tools[i].hidden = true;
    },
    open() {
      /** @type {import('./popups.js').MenuEntry[]} */
      const items = [];
      for (const el of tools.filter(t => t.hidden)) {
        if (el.classList.contains(SEP_CLASS)) {
          if (items.length) items.push(SEPARATOR);
          continue;
        }
        const command = /** @type {MdCommand} */ (el.dataset.md);
        const hint = command in KEYS_OF ? KEYS_OF[/** @type {keyof typeof KEYS_OF} */ (command)] : undefined;
        items.push({ label: el.getAttribute('aria-label') ?? '', icon: FORMAT_ICONS[command], hint, action: () => run(command) });
      }
      showMenu(items, more, { keepFocus: true });
    },
  };
}

/**
 * The buttons showing where the selection is: the heading button of its level (none for paragraphs or lines of
 * different levels), and those of the formats it's in.
 * @param {HTMLElement[]} buttons the heading buttons and the formatting ones that show pressed
 * @param {EditTarget} target
 */
function showPressed(buttons, target) {
  // Read once: in Rich, finding the selection's place in the Markdown is the costly part.
  const sel = target.selected();
  const level = sel ? headingLevelOf(sel.text, sel.start, sel.end) : PARAGRAPH;
  const on = sel ? activeCommands(sel.text, sel.start, sel.end) : new Set();
  for (const button of buttons) {
    const pressed = button.dataset.heading ? Number(button.dataset.heading) === level : on.has(/** @type {MdCommand} */ (button.dataset.md));
    button.setAttribute('aria-pressed', String(pressed));
  }
}

/**
 * `draw` run at the next frame, however often it's asked for before then: typing fires input and keyup.
 * @param {() => void} draw
 */
function onceAFrame(draw) {
  let asked = false;
  return () => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      draw();
    });
  };
}

/**
 * The formatting tools for the Notepad's text box and its Rich view, in the Markdown toolbar `bar`. The buttons show
 * while `on.toolbar` says so; the text box's keys work while `on.keys` does, and Rich's whenever Rich shows, with the
 * toolbar hidden too.
 * @param {HTMLTextAreaElement} area
 * @param {Element} bar
 * @param {{ toolbar: () => boolean, keys: () => boolean }} on
 * @param {{ target: EditTarget, on: () => boolean }} rich
 */
export function formatRow(area, bar, on, rich) {
  const row = document.createElement('span');
  Object.assign(row, { className: `${ROW_CLASS} files-tools`, hidden: true, innerHTML: rowHtml() });
  bar.prepend(row);
  const pressables = /** @type {HTMLElement[]} */ ([...row.querySelectorAll('[aria-pressed]')]);
  const more = /** @type {HTMLButtonElement} */ (row.querySelector(`[data-md="${MORE}"]`));
  // The buttons and lines after the heading buttons: what More takes from the end.
  const children = /** @type {HTMLElement[]} */ ([...row.children]);
  const tools = children.slice(children.findIndex(el => el.classList.contains(SEP_CLASS)) + 1).filter(el => el !== more);
  const text = textTarget(area);
  const target = () => (rich.on() ? rich.target : text);
  /** @param {MdCommand} command */
  const run = command => runOn(target(), command);
  const spill = overflow(row, tools, more, run);
  const syncPressed = onceAFrame(() => { if (!row.hidden) showPressed(pressables, target()); });

  // The buttons leave the focus (and the selection) in the text box.
  row.addEventListener('mousedown', e => { if (/** @type {Element} */ (e.target).closest(BUTTONS)) e.preventDefault(); });
  row.addEventListener('click', e => {
    const button = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest(BUTTONS));
    if (!button) return;
    if (button === more) return spill.open();
    if (button.dataset.heading) headingTo(target(), Number(button.dataset.heading));
    else run(/** @type {MdCommand} */ (button.dataset.md));
    syncPressed();
  });
  area.addEventListener('keydown', e => {
    const edit = on.keys() ? keyEdit(e, area) : null;
    if (!edit) return;
    e.preventDefault();
    e.stopPropagation();
    typeEdit(area, edit);
  });
  richKeys(rich.target, rich.on, run);
  for (const kind of ['keyup', 'mouseup', 'input', 'focus']) {
    for (const el of [area, rich.target.el]) el.addEventListener(kind, () => { if (!row.hidden) syncPressed(); });
  }
  new ResizeObserver(spill.fit).observe(row);

  return {
    /** Shown or hidden with the Markdown toolbar; drawn for the page's caret line. */
    refresh() {
      row.hidden = !on.toolbar();
      if (row.hidden) return;
      syncPressed();
      spill.fit();
    },
  };
}
