// @ts-check
// A Markdown page's Rich view in the Notepad (js/notepadpreview.js shows it): the page as it reads, written in. Each
// block at the top is drawn on its own and remembers its Markdown; a block not edited writes back exactly as it was,
// an edited one as js/htmlmarkdown.js reads it, and the page's text (what Save writes) follows every change. A block
// the view can't write back as it is (a comment, raw HTML, a relative link) shows but can't be edited here, so nothing
// in it is lost. The format row's commands run on the Markdown (js/markdownedit.js) at the places the selection maps
// to, and the page is drawn again; a paste comes in as Markdown, its HTML read apart from the page and never run.
// Undo and Redo are the view's own (js/edithistory.js), since it redraws the page.

import { markdownChunks } from './markdown.js';
import { htmlMarkdown, htmlMarkdownPaste } from './htmlmarkdown.js';
import { joinPieces, shownAt, sourceAt, writesBack, linkAround, unlink, addLink, linkable, insertMarkdown, editKeepsBlocks } from './richtext.js';
import { editHistory } from './edithistory.js';
import { MIXED_HEADINGS } from './markdownedit.js';
import { textBefore, pointAt, showRange } from './richcaret.js';
import { modal, DIALOG_ERROR } from './dialogs.js';
import { escapeHtml } from './ui.js';
import { find, field, showError } from './dom.js';

/** @typedef {import('./markdown.js').MdChunk} MdChunk */
/** @typedef {import('./markdownlines.js').Edit} Edit */
/** @typedef {import('./richtext.js').Span} Span */
/** The page after a change, and how many characters of text came before the caret. @typedef {{ text: string, caret: number }} Step */
/** One of the view's blocks read back: its nodes, its Markdown and where that went in the text. @typedef {{ nodes: Node[], source: string, span: Span }} Part */

/** On each block, the index of the page's block it was drawn from. */
const CHUNK_ATTR = 'data-md-chunk';
/** On a block that's shown but not edited here, and on the view while it's written in (css/notepadmd.css). */
const KEEP_CLASS = 'md-keep';
const EDITING_CLASS = 'md-editing';
const KEEP_TITLE = 'Edit this part in Source';
const TASK_CLASS = 'md-task';
const CHECKBOX = 'input[type="checkbox"]';
const HEADINGS = 'h1, h2, h3, h4, h5, h6';
const CODE_BLOCK = 'pre';
const LIST_ITEM = 'li';
const HTML_TYPE = 'text/html';
/** The editing the view does itself, or doesn't allow (a format the Markdown can't write: underline, colours). */
const INPUT = Object.freeze({ undo: 'historyUndo', redo: 'historyRedo', paragraph: 'insertParagraph', format: 'format' });
const KEY = Object.freeze({ undo: 'KeyZ', redo: 'KeyY' });
const LINK_DIALOG = 'np-link';
const LF = '\n';
const BLANK = `${LF}${LF}`;

/** @param {Node | null | undefined} node */
const elementOf = node => (node instanceof Element ? node : node?.parentElement ?? null);
/** @param {Node | undefined} node */
const isKept = node => node instanceof Element && node.classList.contains(KEEP_CLASS);
/** @param {EventTarget | null} target */
const isBox = target => target instanceof HTMLInputElement && target.type === 'checkbox';

/**
 * Asks for a link's address: a web or mail address, as the page's links open (null when cancelled).
 * @param {string} initial
 * @returns {Promise<string | null>}
 */
export function askLinkAddress(initial) {
  return modal(LINK_DIALOG, `<h3>Link</h3>
    <input class="field" data-address placeholder="https://" spellcheck="false" autocomplete="off" value="${escapeHtml(initial)}" autofocus>
    <p class="dialog-error" hidden></p>
    <div class="dialog-actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>Add link</button></div>`,
  (dialog, close) => {
    const input = field(dialog, '[data-address]');
    return {
      submit: () => (linkable(input.value) ? close(input.value.trim()) : showError(find(dialog, DIALOG_ERROR), 'A web or mail address')),
    };
  });
}

export class RichEditor {
  /** @type {HTMLElement} */ el;
  /** Marks over several lines go on each line's words (js/notepadformat.js): the selection here can't see markers. */
  lineWise = true;
  /** @type {(text: string) => void} */ #onEdit;
  /** @type {(initial: string) => Promise<string | null>} */ #askAddress;
  /** @type {() => void} */ #onRefused;
  #on = false;
  /** The page shown (its Undo is its own). @type {unknown} */ #page = null;
  #text = '';
  /** @type {MdChunk[]} */ #chunks = [];
  #tail = '';
  /** Where the blocks kept as written are in the page's text. @type {{ from: number, to: number }[]} */ #kept = [];
  /** Each block's HTML as drawn: a block that still has it isn't edited. @type {string[]} */ #drawn = [];
  /** The selection last made in the view, for commands and a focus coming back. @type {Range | null} */ #range = null;
  #history;

  /**
   * @param {HTMLElement} el the page as it reads (the Notepad's preview)
   * @param {{ onEdit: (text: string) => void, askAddress: (initial: string) => Promise<string | null>, now: () => number,
   *   onRefused: () => void }} o
   *   onEdit: the page's new text after each change; onRefused: an edit left undone, as it reached into a block kept as
   *   written
   */
  constructor(el, o) {
    this.el = el;
    this.#onEdit = o.onEdit;
    this.#askAddress = o.askAddress;
    this.#onRefused = o.onRefused;
    /** @type {ReturnType<typeof editHistory<Step>>} */
    this.#history = editHistory(o.now);
    this.#wire();
  }

  /** Whether the view is being written in (the page shown in Rich). */
  get active() { return this.#on; }

  get #doc() { return this.el.ownerDocument; }

  /** The text in some HTML, as the DOM counts it. @param {string} html */
  #textOf = html => this.#template(html).textContent ?? '';
  /** Some HTML's nodes, apart from the page: nothing in it runs. @param {string} html */
  #parse = html => this.#template(html).childNodes;
  /** @param {string} html */
  #template(html) {
    const template = this.#doc.createElement('template');
    template.innerHTML = html;
    return template.content;
  }

  /**
   * The page shown to be written in, the caret at `caret` in its text. The same page shown already with this text stays
   * as it is (its caret, its Undo); another page starts its Undo afresh.
   * @param {string} text @param {number} caret @param {unknown} page which page it is
   */
  show(text, caret, page) {
    if (this.#on && text === this.#text && page === this.#page) return;
    this.#on = true;
    this.#page = page;
    Object.assign(this.el, { contentEditable: String(true), spellcheck: false });
    this.el.classList.add(EDITING_CLASS);
    this.#doc.execCommand('defaultParagraphSeparator', false, 'p');
    this.#draw(text);
    this.#place(caret, caret);
    const range = this.#range;
    const first = this.el.firstChild;
    this.#history.reset({ text, caret: range && first ? textBefore(first, range.startContainer, range.startOffset) : 0 });
  }

  /** The view back to reading only (Split, Source, a plain page). */
  off() {
    if (!this.#on) return;
    this.#on = false;
    this.el.removeAttribute('contenteditable');
    this.el.classList.remove(EDITING_CLASS);
    this.#range = null;
  }

  /** The caret into the view, where it was left. */
  focus() {
    this.el.focus({ preventScroll: true });
    if (!this.#range) return;
    const selection = this.#doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(this.#range);
  }

  /** @param {string} text */
  #draw(text) {
    const { chunks, tail } = markdownChunks(text);
    this.el.innerHTML = chunks.map((chunk, i) => {
      const kept = writesBack(chunk, this.#parse) ? '' : ` contenteditable="false" class="${KEEP_CLASS}" title="${KEEP_TITLE}"`;
      return `<div ${CHUNK_ATTR}="${i}"${kept}>${chunk.html}</div>`;
    }).join('');
    for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (this.el.querySelectorAll(`[${CHUNK_ATTR}]:not(.${KEEP_CLASS}) ${CHECKBOX}`))) box.disabled = false;
    this.#drawn = [...this.el.children].map(child => child.innerHTML);
    this.#kept = chunks.filter((_, i) => isKept(this.el.children[i])).map(({ from, to }) => ({ from, to }));
    this.#chunks = chunks;
    this.#tail = tail;
    this.#text = text;
    this.#range = null;
  }

  /**
   * The view read back: each block, kept as written when it isn't edited, else written from what it holds now; what
   * was typed outside the blocks is written as blocks of its own.
   * @returns {{ text: string, parts: Part[], kept: { from: number, to: number }[] }}
   */
  #read() {
    /** @type {{ nodes: Node[], piece: import('./richtext.js').Piece }[]} */
    const parts = [];
    /** @type {Node[]} */
    let run = [];
    const flush = () => {
      if (run.length) parts.push({ nodes: run, piece: { source: htmlMarkdown(run), kept: false } });
      run = [];
    };
    for (const node of this.el.childNodes) {
      const i = node instanceof Element && node.hasAttribute(CHUNK_ATTR) ? Number(node.getAttribute(CHUNK_ATTR)) : -1;
      const chunk = this.#chunks[i];
      if (!chunk) {
        run.push(node);
        continue;
      }
      flush();
      const piece = /** @type {Element} */ (node).innerHTML === this.#drawn[i]
        ? { source: chunk.source, kept: true, index: i, before: chunk.before }
        : { source: htmlMarkdown(node.childNodes), kept: false };
      parts.push({ nodes: [node], piece });
    }
    flush();
    const { text, spans } = joinPieces(parts.map(p => p.piece), { count: this.#chunks.length, tail: this.#tail });
    // The blocks kept out of the view's reach, where they are in the text: no edit may reach into them.
    const kept = parts.flatMap((p, k) => (p.piece.kept && isKept(p.nodes[0]) && spans[k] ? [/** @type {{ from: number, to: number }} */ (spans[k])] : []));
    return { text, parts: parts.map((p, k) => ({ nodes: p.nodes, source: p.piece.source, span: spans[k] })), kept };
  }

  /**
   * Where a point in the view is in the page's text.
   * @param {{ text: string, parts: Part[] }} read @param {Node} node @param {number} offset @param {boolean} isEnd
   */
  #sourceOf(read, node, offset, isEnd) {
    if (node === this.el) {
      // Between the view's own blocks: the start of the one after, or the end of the last.
      const after = this.el.childNodes[offset];
      if (!after) return read.text.length;
      [node, offset] = [after, 0];
    }
    const k = read.parts.findIndex(p => p.nodes.some(n => n === node || n.contains(node)));
    const part = read.parts[k];
    if (!part?.span) return read.parts.slice(k + 1).find(p => p.span)?.span?.from ?? read.text.length;
    return part.span.from + sourceAt(part.source, textBefore(part.nodes[0], node, offset), this.#textOf, isEnd);
  }

  /** The selection in the view, or the one last made there. */
  #currentRange() {
    const selection = this.#doc.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    return range && this.el.contains(range.startContainer) && this.el.contains(range.endContainer) ? range : this.#range;
  }

  /** The page's text and where the selection is in it: what the format row's commands work on. */
  selected() {
    const read = this.#on ? this.#read() : null;
    const sel = read ? this.#selectionIn(read) : null;
    return read && sel ? { text: read.text, ...sel } : null;
  }

  /** Where the selection is in the text read back, or null when there's none in the view. @param {{ text: string, parts: Part[] }} read */
  #selectionIn(read) {
    const range = this.#currentRange();
    if (!range) return null;
    const start = this.#sourceOf(read, range.startContainer, range.startOffset, false);
    const end = range.collapsed ? start : Math.max(start, this.#sourceOf(read, range.endContainer, range.endOffset, true));
    return { start, end };
  }

  /** Where the caret is in the page's text, for Source to put its own there; null when the view isn't written in. */
  sourceCaret() {
    return this.selected()?.start ?? null;
  }

  /** The heading level the selection is in: 0 for none, MIXED_HEADINGS when its ends differ. */
  headingLevel() {
    const range = this.#on ? this.#currentRange() : null;
    if (!range) return 0;
    const level = (/** @type {Node} */ node) => {
      const heading = elementOf(node)?.closest(HEADINGS);
      return heading && this.el.contains(heading) ? Number(heading.nodeName.slice(1)) : 0;
    };
    const start = level(range.startContainer);
    return start === level(range.endContainer) ? start : MIXED_HEADINGS;
  }

  /**
   * The point a place in the page's text is drawn at: in the block holding it (or the next), as far into its text as
   * the place shows.
   * @param {number} at
   */
  #pointOf(at) {
    const chunks = this.#chunks;
    let i = chunks.findIndex(chunk => at <= chunk.to);
    if (i < 0) i = chunks.length - 1;
    const chunk = chunks[i];
    const block = this.el.children[i];
    if (!chunk || !block) return { node: /** @type {Node} */ (this.el), offset: 0 };
    const inside = Math.max(0, Math.min(at, chunk.to) - chunk.from);
    const atEnd = inside >= chunk.source.length || chunk.source[inside] === LF;
    return pointAt(block, shownAt(chunk.source, inside, this.#textOf), atEnd);
  }

  /** The selection kept at places in the page's text (just drawn), shown in the view. @param {number} start @param {number} end */
  #place(start, end) {
    const from = this.#pointOf(start);
    const to = end === start ? from : this.#pointOf(end);
    const range = this.#doc.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    this.#range = range;
    showRange(this.el, range);
  }

  /** How many characters of text come before the caret. */
  #caretCount() {
    const range = this.#currentRange();
    return range && this.el.firstChild ? textBefore(this.el.firstChild, range.startContainer, range.startOffset) : 0;
  }

  /**
   * A command's edit (or a paste's): the page drawn again from its new text, the selection where the edit puts it.
   * @param {Edit} edit
   */
  apply(edit) {
    const read = this.#read();
    if (!editKeepsBlocks(read.kept, read.text, edit.text, this.#selectionIn(read))) return this.#refuse();
    this.#draw(edit.text);
    this.#place(edit.selectionStart, edit.selectionEnd);
    this.focus();
    this.#onEdit(edit.text);
    this.#history.record({ text: edit.text, caret: this.#caretCount() }, false);
  }

  /** Link: the link the selection is in taken off, else one made from it to an address asked for. */
  async link() {
    const sel = this.selected();
    if (!sel) return;
    const around = linkAround(sel.text, sel.start, sel.end);
    if (around) return this.apply(unlink(sel.text, around));
    const picked = sel.text.slice(sel.start, sel.end).trim();
    const address = await this.#askAddress(linkable(picked) ? picked : '');
    if (address && this.#on) this.apply(addLink(sel.text, sel.start, sel.end, address));
    else this.focus();
  }

  /** What was typed (or a task box ticked) read back into the page's text. @param {boolean} typing */
  #changed(typing) {
    const { text, kept } = this.#read();
    if (text === this.#text) return;
    // Typed by the browser, so checked after the fact: an edit that would take in blocks it didn't touch (a comment or
    // a fence opened above them), kept ones or not, is taken back before it reaches the page's text.
    if (!editKeepsBlocks(this.#kept, this.#text, text, null)) return this.#takeBack();
    this.#text = text;
    this.#kept = kept;
    this.#onEdit(text);
    this.#history.record({ text, caret: this.#caretCount() }, typing);
  }

  /** The view drawn again from the page's text as it was, the caret where it is now, and the edit refused. */
  #takeBack() {
    const caret = this.#caretCount();
    this.#draw(this.#text);
    const point = pointAt(this.el, caret, false);
    const range = this.#doc.createRange();
    range.setStart(point.node, point.offset);
    this.#range = range;
    this.focus();
    this.#refuse();
  }

  /** Undo (or Redo): the page as it was, the caret where it was then. @param {boolean} back */
  #step(back) {
    const step = back ? this.#history.undo() : this.#history.redo();
    if (!step) return;
    this.#draw(step.text);
    const point = pointAt(this.el, step.caret, false);
    const range = this.#doc.createRange();
    range.setStart(point.node, point.offset);
    this.#range = range;
    this.focus();
    showRange(this.el, range);
    this.#onEdit(step.text);
  }

  /**
   * Pasted or dropped: Markdown from its HTML (read apart from the page, so nothing in it runs), else its text as it
   * is, put in at the selection.
   * @param {DataTransfer | null} data
   */
  #insert(data) {
    const html = data?.getData(HTML_TYPE) ?? '';
    const plain = (data?.getData('text/plain') ?? '').replace(/\r\n?/g, LF);
    // A heading or a list pasted is blocks of its own, as its HTML says; words go within the line.
    const { md, blocks } = html ? htmlMarkdownPaste(new DOMParser().parseFromString(html, HTML_TYPE).body.childNodes)
      : { md: plain, blocks: undefined };
    if (!md) return;
    const split = blocks ?? md.includes(BLANK) ? this.#splitAround(md) : null;
    const sel = split ? null : this.selected();
    if (split) this.apply(split);
    else if (sel) this.apply(insertMarkdown(sel.text, sel.start, sel.end, md, blocks));
  }

  /**
   * Blocks pasted into the middle of a block: the block split at the selection in the view, each side written from
   * what it holds (so a bold or a link the selection was in closes before the blocks and opens again after them), the
   * blocks between on lines of their own. Null where the selection isn't in the view's blocks.
   * @param {string} md
   * @returns {Edit | null}
   */
  #splitAround(md) {
    const range = this.#currentRange();
    const read = this.#read();
    const holding = (/** @type {Node} */ node) => read.parts.find(p => p.span && p.nodes.some(n => n === node || n.contains(node)));
    const first = range && holding(range.startContainer);
    const last = range && holding(range.endContainer);
    if (!range || !first?.span || !last?.span || first.nodes.some(isKept) || last.nodes.some(isKept)) return null;
    const side = (/** @type {(r: Range) => void} */ set) => {
      const piece = this.#doc.createRange();
      set(piece);
      return htmlMarkdown(piece.cloneContents().childNodes);
    };
    const before = side(r => { r.setStartBefore(first.nodes[0]); r.setEnd(range.startContainer, range.startOffset); });
    const after = side(r => { r.setStart(range.endContainer, range.endOffset); r.setEndAfter(last.nodes[last.nodes.length - 1]); });
    const lead = before.trim() ? before + BLANK : '';
    const middle = lead + md + (after.trim() ? BLANK + after : '');
    const caret = first.span.from + lead.length + md.length;
    const text = read.text.slice(0, first.span.from) + middle + read.text.slice(last.span.to);
    return { text, selectionStart: caret, selectionEnd: caret };
  }

  /** A new item after a task (Enter) gets a box of its own, the caret after it. */
  #carryTaskBox() {
    const range = this.#currentRange();
    const item = elementOf(range?.startContainer)?.closest(LIST_ITEM);
    if (!item || !item.previousElementSibling?.classList.contains(TASK_CLASS) || item.querySelector(`:scope > ${CHECKBOX}`)) return;
    const box = this.#doc.createElement('input');
    box.type = 'checkbox';
    item.classList.add(TASK_CLASS);
    item.prepend(box, ' ');
    this.#doc.getSelection()?.collapse(item, 2); // after the box and its space
  }

  /** An edit left undone: it would have reached into a block kept as written. */
  #refuse() {
    this.#onRefused();
  }

  /**
   * Whether the browser's own edit (typing over a selection, deleting, cutting) reaches a block kept as written: it
   * would take the block with it.
   * @param {InputEvent} e
   */
  #reachesKept(e) {
    const kept = [...this.el.querySelectorAll(`.${KEEP_CLASS}`)];
    if (!kept.length) return false;
    const targets = e.getTargetRanges();
    const current = this.#currentRange();
    const ranges = targets.length ? targets.map(target => {
      const range = this.#doc.createRange();
      range.setStart(target.startContainer, target.startOffset);
      range.setEnd(target.endContainer, target.endOffset);
      return range;
    }) : current ? [current] : [];
    return ranges.some(range => !range.collapsed && kept.some(block => range.intersectsNode(block)));
  }

  /** @param {InputEvent} e */
  #beforeInput(e) {
    if (!this.#on) return;
    const type = e.inputType;
    if (type !== INPUT.undo && type !== INPUT.redo && this.#reachesKept(e)) {
      e.preventDefault();
      this.#refuse();
    } else if (type === INPUT.undo || type === INPUT.redo) {
      e.preventDefault();
      this.#step(type === INPUT.undo);
    } else if (type.startsWith(INPUT.format)) {
      e.preventDefault(); // bold, italic and strikethrough come through the format row (js/notepadformat.js)
    } else if (type === INPUT.paragraph && elementOf(this.#currentRange()?.startContainer)?.closest(CODE_BLOCK)) {
      e.preventDefault(); // Enter in a code block is a line within it, not a new block
      this.#doc.execCommand('insertLineBreak');
    }
  }

  /** Undo and Redo by their keys too, where the web view sends no history input for them. @param {KeyboardEvent} e */
  #key(e) {
    if (!this.#on || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const undo = e.code === KEY.undo && !e.shiftKey;
    const redo = (e.code === KEY.undo && e.shiftKey) || (e.code === KEY.redo && !e.shiftKey);
    if (!undo && !redo) return;
    e.preventDefault();
    e.stopPropagation();
    this.#step(undo);
  }

  /** Ticks or clears a task's box itself (a box in written-in text isn't always clickable), as a change of its own. @param {MouseEvent} e */
  #boxDown(e) {
    if (!this.#on || !isBox(e.target) || /** @type {HTMLInputElement} */ (e.target).disabled) return;
    e.preventDefault();
    const box = /** @type {HTMLInputElement} */ (e.target);
    box.checked = !box.checked;
    box.toggleAttribute('checked', box.checked);
    this.#changed(false);
  }

  #wire() {
    const el = this.el;
    el.addEventListener('beforeinput', e => this.#beforeInput(e));
    el.addEventListener('input', e => {
      if (!this.#on) return;
      if (/** @type {InputEvent} */ (e).inputType === INPUT.paragraph) this.#carryTaskBox();
      this.#changed(true);
    });
    el.addEventListener('keydown', e => this.#key(e));
    el.addEventListener('mousedown', e => this.#boxDown(e));
    // The box was ticked on mousedown: the click's own toggle is undone.
    el.addEventListener('click', e => { if (this.#on && isBox(e.target)) e.preventDefault(); });
    el.addEventListener('paste', e => {
      if (!this.#on) return;
      e.preventDefault();
      this.#insert(e.clipboardData);
    });
    el.addEventListener('drop', e => {
      if (!this.#on) return;
      e.preventDefault();
      const range = this.#doc.caretRangeFromPoint?.(e.clientX, e.clientY);
      // Put in where it's dropped, not at the selection the view had; never into a block kept as written. The element
      // under the pointer says so too: over a kept block macOS gives a caret outside it, which would let the drop in.
      const over = this.#doc.elementFromPoint(e.clientX, e.clientY);
      if ([over, range && elementOf(range.startContainer)].some(at => at?.closest(`.${KEEP_CLASS}`))) return this.#refuse();
      if (range && el.contains(range.startContainer)) {
        this.#doc.getSelection()?.removeAllRanges();
        this.#doc.getSelection()?.addRange(range);
        this.#range = range;
      }
      this.#insert(e.dataTransfer);
    });
    // Where the selection is, kept for commands and for the caret coming back after the focus leaves.
    for (const kind of ['keyup', 'mouseup', 'input', 'focusout']) {
      el.addEventListener(kind, () => {
        const selection = this.#doc.getSelection();
        const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
        if (this.#on && range && el.contains(range.startContainer)) this.#range = range.cloneRange();
      });
    }
  }
}
