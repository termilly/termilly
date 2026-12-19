// @ts-check
// A manual popover keeps the picker in the chat view's focus scope but outside pane clipping.
import { ICONS, escapeHtml } from './ui.js';
import { find, scrollIntoList } from './dom.js';
import { matchingChoices } from './todomention.js';

/** @typedef {{text: string, detail: string, value: string, tags: string[]}} Choice */
const OPEN = ':popover-open';
const ROW = '[data-mention]';
const GAP = 8;
const SEARCH = '.mp-search';
const CLEAR = '.mp-clear';
const TITLE = '.mp-title';
const PX = 'px';
const DIALOG = 'dialog';
const BOX = 'border-box';
/** What the list says when nothing matches. */
export const NO_MATCHES = 'No matching items';

/** Mirror the textarea's wrapping up to the caret, including scrolling and the rest of its current word.
 * @param {HTMLTextAreaElement} input
 */
function caret(input) {
  const doc = input.ownerDocument;
  const style = getComputedStyle(input);
  const mirror = doc.createElement('div');
  const marker = doc.createElement('span');
  const rect = input.getBoundingClientRect();
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
    font: style.font, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing, padding: style.padding,
    boxSizing: BOX, width: input.clientWidth + PX, left: rect.left + PX, top: rect.top - input.scrollTop + PX,
  });
  marker.textContent = input.value.slice(input.selectionStart) || '\u200b';
  mirror.append(input.value.slice(0, input.selectionStart), marker);
  doc.body.append(mirror);
  const point = marker.getClientRects()[0] ?? rect;
  mirror.remove();
  return point;
}

/** @param {HTMLElement} box @param {DOMRect} anchor @param {boolean} beside */
function place(box, anchor, beside) {
  const { clientWidth: width, clientHeight: height } = box.ownerDocument.documentElement;
  const below = height - anchor.bottom - GAP;
  const above = anchor.top - GAP;
  box.style.maxHeight = Math.max(0, (beside ? height - GAP : Math.max(above, below)) - GAP) + PX;
  let x = anchor.left;
  let y = anchor.top;
  if (beside) {
    if (anchor.right + box.offsetWidth + GAP * 2 <= width) x = anchor.right + GAP;
    else if (anchor.left >= box.offsetWidth + GAP * 2) x = anchor.left - box.offsetWidth - GAP;
    else x = (width - box.offsetWidth) / 2;
  } else {
    y = below >= box.offsetHeight + GAP || below >= above ? anchor.bottom + GAP : above - box.offsetHeight;
  }
  box.style.left = Math.max(GAP, Math.min(x, width - box.offsetWidth - GAP)) + PX;
  box.style.top = Math.max(GAP, Math.min(y, height - box.offsetHeight - GAP)) + PX;
}

export class MentionPicker {
  /** @type {Choice[]} */ rows = [];
  /** @type {Choice[]} */ matches = [];
  /** @type {Set<string>} */ tags = new Set();
  at = 0;
  start = 0;
  end = 0;
  typed = '';
  empty = NO_MATCHES;
  loading = false;
  /** What the list says is still coming, or went wrong, under the rows. */
  note = '';

  /** @param {HTMLTextAreaElement} input @param {HTMLElement} view */
  constructor(input, view) {
    this.input = input;
    const doc = input.ownerDocument;
    const panel = this.panel = doc.createElement('div');
    panel.className = 'mention-picker';
    panel.popover = 'manual';
    panel.innerHTML = `<div class="mp-head"><div class="mp-title"></div><span></span>
      <input class="field" type="search" placeholder="Search" aria-label="Search mentions" hidden>
      <button class="mp-search btn small" aria-label="Search"></button>
      <button class="mp-filter pane-btn" aria-label="Filter by tags" title="Filter by tags" aria-haspopup="dialog">${ICONS.filter}</button></div>
      <button class="mp-clear btn small" hidden></button><div class="mp-list"></div>
      <div class="mp-foot">↑↓ Navigate &nbsp; ↵ Insert <span>Esc Close</span></div>`;
    view.append(panel);
    this.search = /** @type {HTMLInputElement} */ (find(panel, 'input'));
    this.list = find(panel, '.mp-list');
    this.dialog = doc.createElement(DIALOG);
    this.dialog.className = 'mp-dialog';
    panel.append(this.dialog);
    this.resize = new ResizeObserver(() => {
      if (!panel.isConnected || !panel.matches(OPEN)) this.close();
      else this.position();
    });
    this.wire();
  }

  wire() {
    const { panel, input, search, list, dialog } = this;
    const blur = () => setTimeout(() => {
      const active = input.ownerDocument.activeElement;
      if (active !== input && !panel.contains(active) && !dialog.open) this.close();
    });
    input.addEventListener('blur', blur);
    panel.addEventListener('focusout', blur);
    panel.addEventListener('mouseup', e => e.stopPropagation());
    panel.addEventListener('keydown', e => {
      e.stopPropagation();
      if (!dialog.open && !e.isComposing && this.key(e)) e.preventDefault();
    });
    search.oninput = () => this.render();
    find(panel, SEARCH).onclick = () => {
      search.hidden = !search.hidden;
      search.value = '';
      this.render();
      this.focus();
    };
    find(panel, '.mp-filter').onclick = () => this.filter();
    find(panel, CLEAR).onclick = () => {
      this.tags.clear();
      this.render();
      this.focus();
    };
    list.onmousedown = e => {
      const row = /** @type {Element} */ (e.target).closest(ROW);
      if (!row) return;
      e.preventDefault();
      this.insert(Number(row.getAttribute('data-mention')));
    };
    input.addEventListener('scroll', () => this.position());
    input.addEventListener('click', () => this.close());
    input.addEventListener('keyup', () => {
      if (input.selectionStart !== this.end || input.selectionEnd !== this.end) this.close();
    });
  }

  focus() {
    (this.search.hidden ? this.input : this.search).focus({ preventScroll: true });
  }

  position() {
    if (!this.panel.matches(OPEN)) return;
    if (!this.input.getClientRects().length) return this.close();
    place(this.panel, caret(this.input), false);
    if (this.dialog.open) place(this.dialog, this.panel.getBoundingClientRect(), true);
  }

  /**
   * @param {string} title @param {Choice[]} rows @param {number} start @param {string} typed
   * @param {string} [empty] what an empty list says
   * @param {boolean} [loading] whether the rows are still coming (fill brings them): Enter waits for them
   * @param {string} [note] under the rows
   */
  show(title, rows, start, typed, empty = NO_MATCHES, loading = false, note = '') {
    this.rows = rows;
    this.note = note;
    this.empty = empty;
    this.loading = loading;
    this.start = start;
    this.end = this.input.selectionStart;
    this.typed = typed;
    find(this.panel, TITLE).textContent = title;
    if (!this.panel.matches(OPEN)) {
      this.panel.showPopover();
      this.resize.observe(this.input);
      this.resize.observe(this.input.ownerDocument.documentElement);
    }
    this.render();
  }

  /** Rows that came later (loaded) for the open list; what's typed and filtered stays. @param {Choice[]} rows @param {string} [empty] @param {string} [note] */
  fill(rows, empty = NO_MATCHES, note = '') {
    if (!this.panel.matches(OPEN)) return;
    this.rows = rows;
    this.note = note;
    this.empty = empty;
    this.loading = false;
    this.render();
  }

  close() {
    this.resize.disconnect();
    if (!this.panel.matches(OPEN) && !this.dialog.open && !this.list.childElementCount) return;
    this.dialog.close();
    if (this.panel.matches(OPEN)) this.panel.hidePopover();
    this.tags.clear();
    this.loading = false;
    this.search.hidden = true;
    this.search.value = '';
    this.rows = this.matches = [];
    this.list.replaceChildren();
  }

  render() {
    const { panel, search, tags, list } = this;
    const term = search.value.trim().toLowerCase();
    this.matches = matchingChoices(this.rows, this.typed).filter(p => (!tags.size || p.tags.some(tag => tags.has(tag)))
      && (!term || [p.text, p.detail, p.value, ...p.tags].some(text => text.toLowerCase().includes(term))));
    this.at = 0;
    find(panel, TITLE).hidden = find(panel, 'span').hidden = !search.hidden;
    find(panel, 'span').textContent = String(this.matches.length);
    const toggle = find(panel, SEARCH);
    toggle.className = search.hidden ? 'mp-search btn small' : 'mp-search pane-btn';
    toggle.innerHTML = search.hidden ? ICONS.search + ' Search' : ICONS.close;
    toggle.setAttribute('aria-label', search.hidden ? 'Search' : 'Close search');
    const clear = find(panel, CLEAR);
    clear.hidden = !tags.size;
    clear.textContent = `Clear filters (${tags.size})`;
    list.innerHTML = this.matches.map((p, i) => `<div data-mention="${i}" class="${i ? '' : 'on'}">
      <div>${escapeHtml(p.text)}</div><small>${escapeHtml([p.detail, ...p.tags].filter(Boolean).join(' · '))}</small></div>`).join('')
      || `<small>${escapeHtml(this.empty)}</small>`;
    if (this.note) list.insertAdjacentHTML('beforeend', `<small class="mp-note">${escapeHtml(this.note)}</small>`);
    list.scrollTop = 0;
    this.position();
  }

  /** @param {KeyboardEvent} e */
  key(e) {
    if (!this.panel.matches(OPEN)) return false;
    if (e.key === 'Escape') {
      this.close();
      this.input.focus();
    } else if (e.key === 'Tab' && e.target === this.input) {
      if (e.shiftKey) return false;
      find(this.panel, SEARCH).focus();
    } else if (e.target !== this.input && e.target !== this.search) {
      return false;
    } else if (e.key === 'Enter' && !e.shiftKey) {
      // Enter while the rows load would send the half-typed prompt.
      if (this.loading) return true;
      if (!this.matches.length) {
        if (e.target === this.input) this.close();
        return false;
      }
      this.insert(this.at);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const n = this.matches.length;
      if (!n) return true;
      this.list.children[this.at].classList.remove('on');
      this.at = (this.at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      const row = this.list.children[this.at];
      row.classList.add('on');
      scrollIntoList(this.list, row);
    } else return false;
    return true;
  }

  /** @param {number} index */
  insert(index) {
    const pick = this.matches[index];
    if (!pick) return;
    this.input.setRangeText(pick.value + ' ', this.start, this.end, 'end');
    this.close();
    this.input.focus();
    this.input.dispatchEvent(new Event('input'));
  }

  filter() {
    const draft = new Set(this.tags);
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const row of this.rows) for (const tag of row.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    const { dialog } = this;
    dialog.innerHTML = `<div class="mp-title">Filter by tags</div><input class="field" type="search" autofocus placeholder="Find a tag" aria-label="Find a tag">
      <div class="mp-tags"></div><div class="mp-actions"><span></span><button class="btn">Cancel</button><button class="mp-ok btn primary">OK</button></div>`;
    const field = /** @type {HTMLInputElement} */ (find(dialog, 'input'));
    const chips = find(dialog, '.mp-tags');
    const update = () => { find(dialog, 'span').textContent = `${draft.size} selected`; };
    for (const tag of [...counts.keys()].sort((a, b) => a.localeCompare(b))) {
      const chip = dialog.ownerDocument.createElement('button');
      chip.className = 'btn small';
      chip.textContent = `${tag}  ${counts.get(tag)}`;
      chip.setAttribute('aria-pressed', String(draft.has(tag)));
      chip.onclick = () => {
        if (draft.has(tag)) draft.delete(tag);
        else draft.add(tag);
        chip.setAttribute('aria-pressed', String(draft.has(tag)));
        update();
      };
      chips.append(chip);
    }
    update();
    field.oninput = () => {
      for (const chip of chips.querySelectorAll('button')) chip.hidden = !chip.textContent.toLowerCase().includes(field.value.trim().toLowerCase());
    };
    find(dialog, '.mp-actions button').onclick = () => dialog.close();
    find(dialog, '.mp-ok').onclick = () => {
      this.tags = draft;
      dialog.close();
      this.render();
    };
    dialog.onclose = () => { if (this.panel.matches(OPEN)) this.focus(); };
    dialog.showModal();
    this.position();
  }
}
