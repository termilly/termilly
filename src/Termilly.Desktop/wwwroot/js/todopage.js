// @ts-check
// A To do task's page: its title and description, which save themselves as they're typed, its status, tags, steps and files,
// what its agents said, and its history. js/todopanel.js opens it over the list, or beside it in a wide window of its own,
// and does what its buttons (data-td) say. Only what changed is drawn again, so a box typed in is never touched.

import { escapeHtml, ICONS } from './ui.js';
import { targetOf, find } from './dom.js';
import { detailLines, statusOf, subProgress, TASK_STATUS } from './todolist.js';
import { keepTicks } from './todosteps.js';
import { historyLines, whenWords } from './todohistory.js';
import { linkedHtml, LINK_SELECTOR } from './todotext.js';
import { pathsIn } from './todolinks.js';
import { issueCardsHtml } from './todogithub.js';
import { attach, removeFile, takeOff } from './todofiles.js';
import { cardsHtml, showPictures } from './todofileview.js';
import { isLongPaste, mention, pastedFiles, withMentions, TEXT_FILE } from './todofilenames.js';
import { toastHere, TOAST } from './toasts.js';
import { SavedBox, fitBox } from './savedbox.js';
import { canSave, oneLine, wordsOf } from './todoedits.js';

/** @typedef {import('./todo.js').ListRef} ListRef */
/** @typedef {import('./todofiles.js').Attachment} Attachment */

/** What its own buttons do (data-td). */
export const PAGE_ACTION = Object.freeze({
  back: 'back', attach: 'attach', tick: 'tick', removeStep: 'removeStep', sendBack: 'sendBack', cancelBack: 'cancelBack', sendNow: 'sendNow', save: 'save',
});

/**
 * What the page is given by the panel: pieces it draws the same in a row, and what it does with a task.
 * @typedef {object} PageParts
 * @property {(task: TodoTask) => string} status its status button, with the status in words
 * @property {(task: TodoTask) => string} who who has it now, its team run, the terminal it came from, its issue
 * @property {(task: TodoTask) => string} tags
 * @property {(task: TodoTask) => string} outcome what its agents said and ask for
 * @property {(task: TodoTask) => string} choices Review's buttons
 * @property {(task: TodoTask, linked: (text: string) => string) => string} steps
 * @property {(task: TodoTask) => string} foot Implement, and what goes with it
 * @property {(task: TodoTask) => string} notEditable why it can only be read (a team run holds it, or it's done); empty when it can be edited
 * @property {(change: { text?: string, details?: string | undefined }, id: string) => void} save
 * @property {(task: TodoTask, said: { words: string, files: string[] }) => boolean} sendBack
 * @property {() => boolean} isNew whether the task was just made, so Save needs no change to save it
 * @property {() => boolean} undraft takes a task just made back into the add field, when it's still only that
 * @property {() => void} leave back to the list
 * @property {{ remove: string, more: string, pickTags: string }} actions the panel's own actions on its buttons
 */

/** @param {string} action @param {string} title @param {string} icon */
const barButton = (action, title, icon) => `<button type="button" class="pane-btn" data-td="${action}" title="${title}" aria-label="${title}">${icon}</button>`;
const ATTACH_BUTTON = `<button type="button" class="td-attach" data-td="${PAGE_ACTION.attach}" title="Attach files. Pasting or dropping them works too">${ICONS.clip}Attach</button>`;
const ATTACH = `[data-td="${PAGE_ACTION.attach}"]`;
const SAVE = `[data-td="${PAGE_ACTION.save}"]`;
const CONTROL = '[data-td]';
const DESCRIPTION = '.td-desc';
/** The page's classes: shown beside the list, with no task on it, with one that can only be read, and with a done one. */
export const PAGE_STATE = Object.freeze({ beside: 'beside', empty: 'no-task', fixed: 'fixed', done: 'done' });
const CLICK_TO_CHANGE = 'Click to change it';
const DETAILS_HINT = 'Details. Paste or drop files here';

/** @param {PageParts['actions']} actions */
const skeleton = actions => `
  <div class="td-page-bar">${barButton(PAGE_ACTION.back, 'Back to the list', ICONS.back)}<span class="td-page-gap"></span>${barButton(actions.remove, 'Delete', ICONS.trash)}${barButton(actions.more, 'More', ICONS.more)}</div>
  <div class="td-page-scroll">
    <textarea class="td-title" rows="1" spellcheck="false" aria-label="Task"></textarea>
    <div class="td-props"><span class="td-slot td-page-status"></span><span class="td-slot td-page-tags"></span><button type="button" class="td-add-tag" data-td="${actions.pickTags}">${ICONS.plus}Tag</button><span class="td-slot td-page-who"></span></div>
    <div class="td-outcome"></div>
    <div class="td-reply" hidden>
      <textarea class="field td-reply-text" rows="3" spellcheck="false" placeholder="What’s still wrong. Paste or drop files here" aria-label="What’s still wrong"></textarea>
      <div class="td-reply-files"></div>
      <div class="td-reply-foot">${ATTACH_BUTTON}<span class="td-edit-actions"><button type="button" class="btn small" data-td="${PAGE_ACTION.cancelBack}">Cancel</button><button type="button" class="btn small primary" data-td="${PAGE_ACTION.sendNow}">Send back</button></span></div>
    </div>
    <div class="td-choices"></div>
    <div class="td-desc" tabindex="0" title="${CLICK_TO_CHANGE}"></div>
    <textarea class="td-desc td-desc-text" hidden spellcheck="false" placeholder="${DETAILS_HINT}. A line starting [ ] is a step, [x] a step done" aria-label="Details"></textarea>
    <div class="td-save-row" hidden><button type="button" class="btn small primary" data-td="${PAGE_ACTION.save}" title="Save (Ctrl+Enter)">Save</button></div>
    <div class="td-issue-cards"></div>
    <div class="td-page-steps"></div>
    <div class="td-page-files"></div>
    <div class="td-history"></div>
  </div>
  <div class="td-page-foot"></div>
  <p class="td-page-none">Pick a task</p>`;

/** @param {string} name @param {string} [count] @param {string} [end] */
const headingHtml = (name, count = '', end = '') => `<div class="td-h">${name}${count ? `<span class="td-progress">${count}</span>` : ''}${end}</div>`;

/** A task's description without its steps. @param {TodoTask} task */
export const notesOf = task => detailLines(task.details).filter(line => !line.sub).map(line => line.text).join('\n').trim();

/** @param {TodoTask} task */
function historyHtml(task) {
  const now = Date.now();
  const lines = historyLines(task).map(({ at, text }) => `<div><time title="${escapeHtml(new Date(at).toLocaleString())}">${whenWords(at, now)}</time><span>${escapeHtml(text)}</span></div>`);
  return `${headingHtml('History')}<div class="td-log">${lines.join('')}</div>`;
}

export class TaskPage {
  /** The task shown, and the list it's in. */
  /** @type {{ ref: ListRef, id: string } | null} */
  #shown = null;
  /** Whether its description is being typed. */
  #typing = false;
  /** Whether the mouse is held down on the page: what's under it mustn't move until it's let go, or the click is lost. */
  #pressed = false;
  /** What's being written to send tasks back with, by task: their words, and the files attached to say it. */
  /** @type {Map<string, { words: string, files: string[] }>} */
  #replies = new Map();
  /** The files still being copied, for what can't go without them. */
  #copying = Promise.resolve();
  /** What each part was last drawn with. */
  /** @type {Map<HTMLElement, string>} */
  #drawn = new Map();
  /** @type {TodoTask | null} */
  #task = null;
  /** The task's words when editing began, for whether Save has anything to save. */
  /** @type {import('./todoedits.js').TaskWords | null} */
  #editFrom = null;

  /**
   * @param {HTMLElement} el
   * @param {PageParts} parts
   */
  constructor(el, parts) {
    this.el = el;
    this.parts = parts;
    el.innerHTML = skeleton(parts.actions);
    /** @param {string} selector */
    const part = selector => /** @type {HTMLElement} */ (find(el, selector));
    this.at = {
      status: part('.td-page-status'), tags: part('.td-page-tags'), who: part('.td-page-who'), outcome: part('.td-outcome'), choices: part('.td-choices'),
      reply: part('.td-reply'), replyFiles: part('.td-reply-files'), desc: part(DESCRIPTION), issues: part('.td-issue-cards'), steps: part('.td-page-steps'),
      files: part('.td-page-files'), history: part('.td-history'), foot: part('.td-page-foot'), scroll: part('.td-page-scroll'),
    };
    this.title = /** @type {HTMLTextAreaElement} */ (part('.td-title'));
    const box = /** @type {HTMLTextAreaElement} */ (part('.td-desc-text'));
    this.replyBox = /** @type {HTMLTextAreaElement} */ (part('.td-reply-text'));
    this.titleSaved = new SavedBox(this.title, text => this.#save({ text: oneLine(text) }));
    this.details = new SavedBox(box, (text, from) => this.#save({ details: keepTicks(text, from.trim(), (this.#task?.details ?? '').trim()).trim() || undefined }));
    this.#wire();
  }

  /** The task shown, by id. */
  get id() {
    return this.#shown?.id ?? null;
  }

  /** @param {{ text?: string, details?: string | undefined }} change */
  #save(change) {
    // A title emptied stays as it was.
    if (!this.#shown || ('text' in change && !change.text)) return;
    this.parts.save(change, this.#shown.id);
  }

  #wire() {
    const { el, title, replyBox } = this;
    const { box } = this.details;
    el.addEventListener('click', e => {
      const view = targetOf(e).closest(DESCRIPTION);
      if (view === this.at.desc && !targetOf(e).closest(LINK_SELECTOR)) this.type(this.#caretAt(e));
    });
    el.addEventListener('pointerdown', () => { this.#pressed = true; });
    // Attach keeps the caret where the file's name goes; Save keeps the box it saves, so the button stays under the click.
    el.addEventListener('mousedown', e => { if (targetOf(e).closest(`${ATTACH}, ${SAVE}`)) e.preventDefault(); });
    for (const kind of ['pointerup', 'pointercancel']) el.addEventListener(kind, () => {
      this.#pressed = false;
      setTimeout(() => this.#maybeRead());
    });
    box.addEventListener('focusout', () => setTimeout(() => this.#maybeRead()));
    title.addEventListener('focusout', () => {
      if (!title.value.trim() && this.#task) title.value = this.#task.text;
      setTimeout(() => this.#drawSave());
    });
    title.addEventListener('focusin', () => this.#drawSave());
    for (const typedIn of [title, box]) typedIn.addEventListener('input', () => this.#drawSave());
    replyBox.addEventListener('input', () => {
      const reply = this.#replies.get(this.id ?? '');
      if (reply) reply.words = replyBox.value;
      fitBox(replyBox);
    });
    el.addEventListener('paste', e => this.#paste(e));
    el.addEventListener('keydown', e => this.#key(e));
  }

  /** The description reads as text again once it's left, unless only the window was (a file dialog, a file dragged in). */
  #maybeRead() {
    const { box } = this.details;
    const doc = box.ownerDocument;
    if (this.#typing && !this.#pressed && doc.activeElement !== box && doc.hasFocus()) this.read();
  }

  // ---- What it shows ----

  /**
   * Draws a part again when it's changed; the control with the focus keeps it.
   * @param {HTMLElement} el
   * @param {string} html
   */
  #put(el, html) {
    if (this.#drawn.get(el) === html) return;
    const controls = () => /** @type {HTMLElement[]} */ ([...el.querySelectorAll(CONTROL)]);
    const focused = controls().indexOf(/** @type {HTMLElement} */ (el.ownerDocument.activeElement));
    el.innerHTML = html;
    this.#drawn.set(el, html);
    if (focused >= 0) controls()[focused]?.focus();
  }

  /**
   * Shows a task as it is now, or that none is picked.
   * @param {ListRef | null} ref
   * @param {TodoTask | null} task
   */
  show(ref, task) {
    const other = this.id !== (task?.id ?? null);
    if (other) this.#leaveTask();
    this.#task = task;
    this.#shown = ref && task ? { ref, id: task.id } : null;
    this.el.classList.toggle(PAGE_STATE.empty, !task);
    if (!task || !ref) return;
    this.el.dataset.task = task.id;
    if (other) this.at.scroll.scrollTop = 0;
    this.#draw(ref, task);
  }

  /** What was typed on the task is saved before another is shown. */
  #leaveTask() {
    this.flush();
    this.#typing = false;
    this.#editFrom = null;
    this.title.value = '';
    this.details.box.value = '';
  }

  /** Saves what's typed and isn't saved yet. */
  flush() {
    this.titleSaved.flush();
    this.details.flush();
  }

  /**
   * @param {ListRef} ref
   * @param {TodoTask} task
   */
  #draw(ref, task) {
    const { at, parts } = this;
    const why = parts.notEditable(task);
    const fixed = !!why;
    if (fixed) this.#typing = false;
    this.el.classList.toggle(PAGE_STATE.fixed, fixed);
    this.el.classList.toggle(PAGE_STATE.done, !!task.done);
    at.desc.title = why || CLICK_TO_CHANGE;
    this.title.readOnly = fixed;
    this.titleSaved.take(task.text);
    this.#put(at.status, parts.status(task));
    this.#put(at.tags, parts.tags(task));
    this.#put(at.who, parts.who(task));
    this.#drawOutcome(task);
    this.#drawDetails(ref, task);
    this.#drawFiles(task, fixed);
    this.#put(at.history, historyHtml(task));
    this.#put(at.foot, parts.foot(task));
    at.foot.hidden = !this.#drawn.get(at.foot);
    this.#drawSave();
  }

  /** Save shows while the title or description is typed in, and can be pressed once there's something to save. */
  #drawSave() {
    const row = find(this.el, '.td-save-row');
    const task = this.#task;
    const editing = !!task && !this.parts.notEditable(task) && (this.#typing || this.el.ownerDocument.activeElement === this.title);
    row.hidden = !editing;
    if (!editing || !task) return;
    this.#editFrom ??= wordsOf(task.text, task.details);
    const typed = wordsOf(this.title.value, this.#typing ? this.details.box.value : task.details);
    /** @type {HTMLButtonElement} */ (find(row, SAVE)).disabled = !canSave({ isNew: this.parts.isNew(), from: this.#editFrom, typed });
  }

  /** Saves what's typed and goes back to the list (Save, Ctrl+Enter). */
  save() {
    this.read();
    this.#editFrom = null;
    this.parts.leave();
  }

  /** What its agents said, the files they attached to show it, and the ways on from Review. @param {TodoTask} task */
  #drawOutcome(task) {
    const { at, parts } = this;
    const inReview = statusOf(task) === TASK_STATUS.review;
    if (!inReview) this.#replies.delete(task.id);
    const reply = this.#replies.get(task.id);
    this.#put(at.outcome, `${parts.outcome(task)}${inReview ? cardsHtml(task.id, (task.files ?? []).filter(file => file.by), false) : ''}`);
    showPictures(at.outcome);
    at.reply.hidden = !reply;
    at.choices.hidden = !!reply;
    this.#put(at.choices, parts.choices(task));
    if (!reply) return;
    if (this.replyBox.value !== reply.words) this.replyBox.value = reply.words;
    this.#put(at.replyFiles, cardsHtml(task.id, (task.files ?? []).filter(file => reply.files.includes(file.name)), true));
    showPictures(at.replyFiles);
    fitBox(this.replyBox);
  }

  /**
   * The description, as text with its links or as the box it's typed in, and the steps in it.
   * @param {ListRef} ref
   * @param {TodoTask} task
   */
  #drawDetails(ref, task) {
    const { at, parts } = this;
    const names = (task.files ?? []).map(file => file.name);
    const redraw = () => this.refresh();
    /** @param {string} text */
    const linked = text => linkedHtml(text, { names, paths: pathsIn(ref, text, redraw) });
    const notes = notesOf(task);
    this.#put(at.desc, notes ? linked(notes) : `<span class="td-hint">${parts.notEditable(task) ? 'No details' : DETAILS_HINT}</span>`);
    at.desc.hidden = this.#typing;
    this.details.box.hidden = !this.#typing;
    if (this.#typing) this.details.take(task.details ?? '');
    this.#put(at.issues, issueCardsHtml(`${task.text}\n${notes}`, redraw));
    const [done, all] = subProgress(task.details);
    this.#put(at.steps, all ? `${headingHtml('Steps', `${done}/${all}`)}${parts.steps(task, linked)}` : '');
  }

  /**
   * Its files, but those shown with what its agent said or in the reply being written.
   * @param {TodoTask} task
   * @param {boolean} fixed
   */
  #drawFiles(task, fixed) {
    const reply = this.#replies.get(task.id)?.files ?? [];
    const inReview = statusOf(task) === TASK_STATUS.review;
    const files = (task.files ?? []).filter(file => !(inReview && file.by) && !reply.includes(file.name));
    this.#put(this.at.files, fixed && !files.length ? '' : `${headingHtml('Files', files.length ? String(files.length) : '', fixed ? '' : ATTACH_BUTTON)}${cardsHtml(task.id, files, !fixed)}`);
    showPictures(this.at.files);
  }

  /** Draws the task again, once something it was waiting for has come. */
  refresh() {
    if (this.#shown && this.#task) this.#draw(this.#shown.ref, this.#task);
  }

  /** Its boxes as tall as their text, in a page with a new width. */
  fit() {
    for (const box of [this.title, this.details.box, this.replyBox]) fitBox(box);
  }

  // ---- Typing ----

  /** Where in the description a click was, so the caret goes there; its end when that isn't known. @param {MouseEvent} e */
  #caretAt(e) {
    const view = this.at.desc;
    const range = view.ownerDocument.caretRangeFromPoint?.(e.clientX, e.clientY);
    const notes = this.#task ? notesOf(this.#task) : '';
    // Steps before or among the words put them elsewhere in the box.
    if (!range || !notes || !view.contains(range.startContainer) || !this.#task?.details?.startsWith(notes)) return undefined;
    const before = range.cloneRange();
    before.setStart(view, 0);
    return before.toString().length;
  }

  /**
   * The description becomes the box it's typed in.
   * @param {number} [caret] its end when not said
   */
  type(caret) {
    if (!this.#task || this.parts.notEditable(this.#task)) return;
    const { box } = this.details;
    const picked = box.ownerDocument.getSelection();
    // Words picked out to copy aren't a click to type.
    if (picked && !picked.isCollapsed && this.at.desc.contains(picked.anchorNode)) return;
    this.#typing = true;
    box.value = this.#task.details ?? '';
    this.refresh();
    box.focus();
    const at = Math.min(caret ?? box.value.length, box.value.length);
    box.setSelectionRange(at, at);
  }

  /** The description reads as text again. */
  read() {
    this.details.flush();
    this.#typing = false;
    this.refresh();
  }

  /** The caret in its title, or the keys on the page itself. @param {boolean} [title] */
  focus(title) {
    if (!title) return this.el.focus();
    this.title.focus();
    this.title.select();
  }

  /** @param {KeyboardEvent} e */
  #key(e) {
    const target = targetOf(e);
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.isComposing) return;
    if (e.key === 'Enter' && target === this.replyBox && ctrl) void this.sendNow();
    else if (e.key === 'Enter' && ctrl && (target === this.title || target === this.details.box)) this.save();
    else if (e.key === 'Enter' && (target === this.title || target === this.at.desc)) this.type();
    else if (e.key === 'Escape') {
      if (!this.#escape(target)) return;
      e.stopPropagation();
    } else return;
    e.preventDefault();
  }

  /**
   * Escape: out of a box to the page, and from there back to the list.
   * @param {HTMLElement} target
   * @returns {boolean} whether it was for the page
   */
  #escape(target) {
    if (target === this.details.box && this.parts.undraft()) return true;
    if (target === this.title || target === this.details.box || target === this.replyBox) {
      if (this.#typing) this.read();
      this.el.focus();
      return true;
    }
    // Beside the list there's nowhere to go back to.
    if (this.el.classList.contains(PAGE_STATE.beside)) return false;
    this.parts.leave();
    return true;
  }

  /** Nothing typed is kept: the task goes back where it came from. */
  forget() {
    this.titleSaved.forget();
    this.details.forget();
  }

  // ---- Files ----

  /** The box a file's name goes in: the reply or the description, whichever is written in. */
  #writing() {
    const { activeElement } = this.el.ownerDocument;
    if (!this.at.reply.hidden && (activeElement === this.replyBox || !this.#typing)) return this.replyBox;
    return this.#typing ? this.details.box : null;
  }

  /**
   * Attaches files to the task shown. While its description or a reply is written, their names go in at the caret.
   * @param {Attachment} what
   * @returns {Promise<string[]>} the names they got
   */
  async attach(what) {
    const { id } = this;
    if (!id || !this.#task || this.parts.notEditable(this.#task)) return [];
    const box = this.#writing();
    const reply = box === this.replyBox ? this.#replies.get(id) : undefined;
    const copied = attach(id, what);
    this.#copying = Promise.all([this.#copying, copied]).then(() => {});
    const { names } = await copied;
    if (reply) reply.files.push(...names);
    // The task may have been left while they were copied.
    if (names.length && box && this.id === id && !box.hidden) this.#insert(box, withMentions(box.value, box.selectionStart, box.selectionEnd, names));
    this.refresh();
    return names;
  }

  /**
   * @param {HTMLTextAreaElement} box
   * @param {{ text: string, caret: number }} next
   */
  #insert(box, next) {
    if (box === this.details.box) return this.details.put(next);
    box.value = next.text;
    box.setSelectionRange(next.caret, next.caret);
    const reply = this.#replies.get(this.id ?? '');
    if (reply) reply.words = next.text;
  }

  /** @param {ClipboardEvent} e */
  #paste(e) {
    const target = targetOf(e);
    const text = e.clipboardData?.getData('text/plain') ?? '';
    const files = pastedFiles([...(e.clipboardData?.files ?? [])], text);
    if (files.length) {
      e.preventDefault();
      void this.attach({ content: files });
    } else if ((target === this.details.box || target === this.replyBox) && isLongPaste(text)) {
      e.preventDefault();
      void this.#attachLong(/** @type {HTMLTextAreaElement} */ (target), text);
    }
  }

  /**
   * A long paste becomes a file, and can be put in as text after all.
   * @param {HTMLTextAreaElement} box
   * @param {string} text
   */
  async #attachLong(box, text) {
    const { id } = this;
    const [name] = await this.attach({ text: { name: TEXT_FILE.pasted, text } });
    if (!name || !id) return;
    toastHere({
      text: `Attached as ${name}`, state: TOAST.done,
      action: { label: 'Paste as text', run: () => this.#asText(id, box, name, text) },
    });
  }

  /**
   * @param {string} id
   * @param {HTMLTextAreaElement} box
   * @param {string} name
   * @param {string} text
   */
  #asText(id, box, name, text) {
    const word = mention(name);
    const at = this.id === id && !box.hidden ? box.value.indexOf(word) : -1;
    // Its name was taken out, or the task left: the file stays, and nothing is lost.
    if (at < 0) return;
    this.#insert(box, { text: box.value.slice(0, at) + text + box.value.slice(at + word.length), caret: at + text.length });
    this.details.flush();
    const reply = this.#replies.get(id);
    if (reply) reply.files = reply.files.filter(file => file !== name);
    takeOff(id, [name]);
    box.focus();
  }

  /** Takes a file off the task, and its name out of a reply. @param {string} name */
  remove(name) {
    const reply = this.#replies.get(this.id ?? '');
    if (reply) {
      reply.files = reply.files.filter(file => file !== name);
      reply.words = reply.words.replaceAll(mention(name), name);
    }
    this.flush();
    if (this.id) removeFile(this.id, name);
  }

  // ---- Sending it back ----

  /** Opens the reply a task in Review is sent back with. */
  beginReply() {
    if (!this.id) return;
    if (!this.#replies.has(this.id)) this.#replies.set(this.id, { words: '', files: [] });
    this.refresh();
    this.replyBox.focus();
  }

  /** Closes the reply; the files attached to say it go with it. */
  cancelReply() {
    const id = this.id ?? '';
    const reply = this.#replies.get(id);
    this.#replies.delete(id);
    if (reply?.files.length) takeOff(id, reply.files);
    this.refresh();
    this.el.focus();
  }

  /** Sends the task back with what the reply says, once its files are copied. */
  async sendNow() {
    const reply = this.#replies.get(this.id ?? '');
    await this.#copying;
    // Cancelled, sent already, or another task is shown by now.
    if (!reply || !this.#task || this.#replies.get(this.id ?? '') !== reply) return;
    if (!reply.words.trim() && !reply.files.length) return void this.replyBox.focus();
    // Sent, the task leaves Review, which ends the reply.
    if (this.parts.sendBack(this.#task, reply)) this.el.focus();
  }
}
