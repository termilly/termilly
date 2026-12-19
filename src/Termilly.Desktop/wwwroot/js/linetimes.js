// @ts-check
// When each line of a terminal's output arrived and its number, counted from the terminal's start, for the column
// left of its output (lineinfo.js). Kept per row of xterm's normal buffer, down to the last row with text on it (the
// cursor may be above it: programs like Claude Code move it back up to redraw); rows a long line wraps onto have none,
// as in an editor. A line keeps the time it first showed. Lines dropped off the top of the scrollback, a resize (xterm
// rewraps the rows) and a cleared screen keep the rest with their text, counting on; clear or cls, wiping the
// scrollback as well, leaves no line behind, and the count starts again at 1. A full-screen program's screen (vim, less)
// isn't counted. More output at once than the scrollback holds drops every row known: the lines that came are then
// counted by their line feeds.
//
// Not followed: a program scrolling part of the screen (a scroll region) or inserting and deleting rows moves text
// without its times; those are full-screen programs' ways, on their own screen.

/** @typedef {{ at: number, number: number }} LineTime */

/** CSI J's modes that erase from the cursor down (the whole screen from its top-left corner), the whole screen and
 * the scrollback. */
const ERASE_BELOW = 0;
const ERASE_SCREEN = 2;
const ERASE_SCROLLBACK = 3;

export class LineTimes {
  /**
   * @param {any} term xterm
   * @param {() => number} now The clock, in ms.
   */
  constructor(term, now) {
    this.term = term;
    this.now = now;
    /** @type {(LineTime | null)[]} One per buffer row, down to the last row written. */
    this.rows = [];
    /** The number of the line on the last row written. */
    this.count = 0;
    /** The number of the line the output had got to at the last look: the cursor's, below the last row written. */
    this.cursorNumber = 1;
    /** Line feeds since the last look. */
    this.feeds = 0;
    /** The scrollback was erased, the screen not (yet), and no line has gone into it since: erasing the screen too
     * leaves no line behind. */
    this.scrollbackErased = false;
    /** Cleared with nothing kept above: every row from the top is known, with no anchor needed until more output. */
    this.fresh = false;
    /** The screen was cleared and nothing written on it since: the cursor, left where it was, marks no line. */
    this.blank = false;
    /** The rows known dropped off the top all at once (or the scrollback was resized below them). */
    this.lost = false;
    /** @type {any} xterm's marker on the start of the last line written: it moves up as lines drop off the top. */
    this.anchor = null;
    /** The row the anchor was on at the last look. */
    this.anchorRow = 0;
    /** @type {number | null} A row to put the anchor on once the normal screen is back (none can be put on it before). */
    this.pendingAnchor = null;
    const normal = () => term.buffer.active === term.buffer.normal;
    this.subscriptions = [
      term.onWriteParsed(() => this.written()),
      term.onResize(() => this.resized()),
      term.onLineFeed(() => { if (normal()) this.feeds++; }),
      // Before xterm erases: what came before is numbered first, then the rows kept follow the erase.
      term.parser.registerCsiHandler({ final: 'J' }, (/** @type {number[]} */ params) => {
        if (!normal()) return false;
        if (params[0] === ERASE_SCREEN || (params[0] === ERASE_BELOW && this.cursorAtTop())) this.erasingScreen();
        else if (params[0] === ERASE_SCROLLBACK) this.erasingScrollback();
        return false; // xterm still erases
      }),
    ];
  }

  /**
   * The line at a row of the normal buffer: when it arrived and its number; null for a row a line wrapped onto, or
   * one not written yet. Call sync() first when the scrollback may have changed since the last output.
   * @param {number} row
   */
  lineAt(row) {
    return this.rows[row] ?? null;
  }

  /** Drops the rows that dropped off the top of the scrollback since the last look (output, or a smaller scrollback). */
  sync() {
    if (!this.anchor || this.lost) return;
    if (this.anchor.isDisposed) {
      this.lost = true;
      this.rows = [];
      return;
    }
    const dropped = this.anchorRow - this.anchor.line;
    if (dropped > 0) this.rows.splice(0, dropped);
    this.anchorRow = this.anchor.line;
  }

  /**
   * Output was parsed: rows written since get their time and number.
   * @param {boolean} [erasing] Just before an erase: only rows with text count (the cursor's place is about to go).
   */
  written(erasing = false) {
    const buffer = this.term.buffer.normal;
    if (this.term.buffer.active !== buffer) return; // a full-screen program's own screen
    if (this.pendingAnchor !== null) this.placeAnchor(this.pendingAnchor);
    const feeds = this.feeds;
    this.feeds = 0;
    this.sync();
    const cursor = buffer.baseY + buffer.cursorY;
    this.blank &&= this.screenBlank();
    const last = this.blank ? this.rows.length - 1 : this.lastWritten(this.rows.length, erasing);
    // After a clear with nothing kept, rows dropped off the top only once the buffer filled up.
    const overflowed = this.fresh && buffer.length === this.term.rows + this.term.options.scrollback;
    const lost = this.lost || (!this.anchor && (!this.fresh || overflowed));
    this.lost = false;
    if (last >= 0) this.fresh = false; // the clear alone, its prompt still to come
    const counted = this.count;
    // Line feeds end on the last row written, or above the cursor when blank rows follow it. The cursor may also have
    // moved down without any: the last row written is a line at least.
    if (lost) this.numberBack(last, Math.max(this.count + 1, this.cursorNumber + feeds + Math.min(0, last - cursor)));
    else this.numberOn(last);
    // A line came after the scrollback was erased: a clear now leaves it behind (in the scrollback, or in the count).
    if (this.count !== counted || buffer.baseY > 0) this.scrollbackErased = false;
    this.cursorNumber = this.blank ? this.count + 1 : this.count + Math.max(0, cursor - last);
    this.placeAnchor(last);
  }

  /**
   * The screen is about to be erased (CSI 2J): its rows start over, counting on, and the scrollback's keep their
   * numbers. xterm erases the screen's rows in place and drops the markers on them, so the anchor goes to the last
   * line in the scrollback first. With the scrollback already erased (sent first, or in a write of its own), no
   * line is left: the count starts again.
   */
  erasingScreen() {
    this.written(true);
    const kept = this.term.buffer.normal.baseY;
    if (this.scrollbackErased && kept === 0) {
      this.startOver();
      return;
    }
    this.rows = this.rows.slice(0, kept);
    this.cursorNumber = this.count + 1;
    this.placeAnchor(kept - 1);
    this.fresh = kept === 0;
    this.blank = true;
  }

  /**
   * The scrollback is about to be erased (CSI 3J). After a 2J (clear, cls, Clear-Host) the screen is blank too: no
   * line is left, and the count starts again. Otherwise the screen's lines keep their numbers: when the last line
   * starts in the scrollback, the anchor goes to its last row instead, which sync() then finds moved up.
   */
  erasingScrollback() {
    this.written(true);
    if (this.screenBlank()) {
      this.startOver();
      return;
    }
    this.scrollbackErased = true;
    const buffer = this.term.buffer.normal;
    if (buffer.baseY === 0 || !this.anchor || this.anchorRow >= buffer.baseY) return; // the anchor stays
    const last = this.lastWritten(buffer.baseY);
    this.anchor.dispose();
    this.anchor = this.term.registerMarker(last - (buffer.baseY + buffer.cursorY));
    this.anchorRow = last;
  }

  /** No line is left from before: numbered from 1 again, as a new terminal's. */
  startOver() {
    this.reset();
    this.count = 0;
    this.cursorNumber = 1;
    this.fresh = true;
    this.blank = true;
  }

  /** Whether the cursor is in the screen's top-left corner. */
  cursorAtTop() {
    const buffer = this.term.buffer.normal;
    return buffer.cursorX === 0 && buffer.cursorY === 0;
  }

  /** Whether the normal screen (the rows below the scrollback) has no text on it. */
  screenBlank() {
    const buffer = this.term.buffer.normal;
    for (let row = buffer.baseY; row < buffer.length; row++) {
      if (buffer.getLine(row)?.translateToString(true)) return false;
    }
    return true;
  }

  /**
   * The last row with text on it, or the cursor's when it has moved along it (unless `textOnly`); looked for from
   * `from` down. Below `from`, the row before it.
   * @param {number} from
   * @param {boolean} [textOnly]
   */
  lastWritten(from, textOnly = false) {
    const buffer = this.term.buffer.normal;
    const cursor = buffer.baseY + buffer.cursorY;
    for (let row = buffer.length - 1; row >= from; row--) {
      if ((!textOnly && row === cursor && buffer.cursorX > 0) || buffer.getLine(row)?.translateToString(true)) return row;
    }
    return from - 1;
  }

  /**
   * Numbers the rows after the ones known, down to `last`, counting on.
   * @param {number} last
   */
  numberOn(last) {
    const at = this.now();
    for (let row = this.rows.length; row <= last; row++) {
      this.rows.push(this.term.buffer.normal.getLine(row)?.isWrapped ? null : { at, number: ++this.count });
    }
  }

  /**
   * Numbers the rows from `last` up, `number` being the last's line's, down to the first number not given yet: rows
   * above that weren't written since.
   * @param {number} last
   * @param {number} number
   */
  numberBack(last, number) {
    if (last < 0) return; // nothing written yet
    const at = this.now();
    const buffer = this.term.buffer.normal;
    const first = this.count + 1;
    this.count = Math.max(this.count, number);
    this.rows = new Array(Math.max(0, last + 1)).fill(null);
    for (let row = last; row >= 0 && number >= first; row--) {
      if (!buffer.getLine(row)?.isWrapped) this.rows[row] = { at, number: number-- };
    }
  }

  /**
   * Puts the anchor on the row the last line written starts on: a row a line wraps onto goes when a wider terminal
   * joins it back up, and its markers with it.
   * @param {number} last
   */
  placeAnchor(last) {
    this.anchor?.dispose();
    this.anchor = null;
    this.pendingAnchor = null;
    if (last < 0) return;
    const buffer = this.term.buffer.normal;
    if (this.term.buffer.active !== buffer) {
      this.pendingAnchor = last; // xterm puts markers on the screen in use: a full-screen program's
      return;
    }
    let start = last;
    while (start > 0 && buffer.getLine(start)?.isWrapped) start--;
    this.anchor = this.term.registerMarker(start - (buffer.baseY + buffer.cursorY));
    this.anchorRow = start;
  }

  /**
   * xterm rewrapped its rows for a new width: the lines are matched up again from the last one written up. (Not by
   * the anchor: xterm misplaces markers when a narrower terminal also drops lines off the top.)
   */
  resized() {
    if ((!this.anchor && this.pendingAnchor === null) || this.lost) return;
    const buffer = this.term.buffer.normal;
    const lines = this.rows.filter(Boolean);
    const last = this.lastWritten(0);
    this.rows = new Array(last + 1).fill(null);
    for (let row = last; row >= 0 && lines.length; row--) {
      if (!buffer.getLine(row)?.isWrapped) this.rows[row] = lines.pop() ?? null;
    }
    this.placeAnchor(last);
  }

  /** The terminal was reset (its shell started again): its screen is new, and the count goes on. */
  reset() {
    this.anchor?.dispose();
    this.anchor = null;
    this.pendingAnchor = null;
    this.rows = [];
    this.lost = false;
    this.scrollbackErased = false;
    this.fresh = false;
    this.blank = false;
    this.feeds = 0;
    this.cursorNumber = this.count + 1;
  }

  dispose() {
    this.anchor?.dispose();
    for (const s of this.subscriptions) s.dispose();
  }
}
