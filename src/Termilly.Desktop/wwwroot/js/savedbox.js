// @ts-check
// A text box that saves itself: a moment after the last key, and when it's left. What it shows can also change under it (an
// agent ticking a step, the phone): it takes that unless something typed isn't saved yet, and keeps its caret.

/** How long after the last key it saves. */
const SAVE_MS = 400;

/** A box as tall as its text (its CSS max-height still holds, then it scrolls). @param {HTMLTextAreaElement} box */
export function fitBox(box) {
  if (!box.offsetParent) return;
  const borders = box.offsetHeight - box.clientHeight;
  box.style.height = 'auto';
  box.style.height = `${box.scrollHeight + borders}px`;
}

export class SavedBox {
  /** @type {ReturnType<typeof setTimeout> | null} */
  #timer = null;
  #composing = false;

  /**
   * @param {HTMLTextAreaElement} box
   * @param {(text: string, from: string) => void} save from: the text the typing started from
   */
  constructor(box, save) {
    this.box = box;
    /** What it showed or saved last. */
    this.from = box.value;
    this.save = save;
    box.addEventListener('input', () => this.typed());
    box.addEventListener('compositionstart', () => { this.#composing = true; });
    box.addEventListener('compositionend', () => { this.#composing = false; });
    box.addEventListener('focusout', () => this.flush());
  }

  /** Something was typed, or put in for the user. */
  typed() {
    fitBox(this.box);
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), SAVE_MS);
  }

  /** Saves what's typed and isn't saved yet. */
  flush() {
    if (this.#timer === null) return;
    clearTimeout(this.#timer);
    this.#timer = null;
    const { from } = this;
    this.from = this.box.value;
    this.save(this.box.value, from);
  }

  /** Leaves what's typed unsaved: what it belongs to is going. */
  forget() {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }

  /**
   * Shows a text that may have changed elsewhere. One that differs only in the spaces around it is what's being typed, saved
   * trimmed: it stays as typed.
   * @param {string} text
   */
  take(text) {
    const { box } = this;
    const busy = this.#timer !== null || this.#composing;
    if (!busy) this.from = text;
    if (!busy && box.value.trim() !== text.trim()) {
      const { selectionStart, selectionEnd } = box;
      box.value = text;
      // Setting the caret takes the focus in some engines: only where it already is.
      if (box.ownerDocument.activeElement === box) box.setSelectionRange(selectionStart, selectionEnd);
    }
    fitBox(box);
  }

  /**
   * Puts a text in as if typed, the caret where it belongs.
   * @param {{ text: string, caret: number }} next
   */
  put({ text, caret }) {
    this.box.value = text;
    this.box.setSelectionRange(caret, caret);
    this.typed();
  }
}
