// @ts-check
// When each line of a terminal's output arrived and its number, counted from the terminal's start, for the column
// left of its output (lineinfo.js). Kept per row of xterm's normal buffer, down to the last row with text on it (the
// cursor may be above it: programs like Claude Code move it back up to redraw); rows a long line wraps onto have none,
// as in an editor. A line keeps the time it first showed. Lines dropped off the top of the scrollback, a resize (xterm
// rewraps the rows) and a cleared screen keep the rest with their text. A full-screen program's screen (vim, less)
// isn't counted. More output at once than the scrollback holds drops every row known: the lines that came are then
// counted by their line feeds.
//
// Not followed: a program scrolling part of the screen (a scroll region) or inserting and deleting rows moves text
// without its times; those are full-screen programs' ways, on their own screen.

/** @typedef {{ at: number, number: number }} LineTime */

/** CSI J's mode that erases the whole screen: its rows start over. (3 erases the scrollback, which the anchor sees.) */
const ERASE_SCREEN = 2;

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
    this.cleared = false;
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
      term.parser.registerCsiHandler({ final: 'J' }, (/** @type {number[]} */ params) => {
        if (params[0] === ERASE_SCREEN && normal()) this.cleared = true;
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

  /** Output was parsed: rows written since get their time and number. */
  written() {
    const buffer = this.term.buffer.normal;
    if (this.term.buffer.active !== buffer) return; // a full-screen program's own screen
    if (this.pendingAnchor !== null) this.placeAnchor(this.pendingAnchor);
    const feeds = this.feeds;
    this.feeds = 0;
    this.sync();
    let lost = this.lost || !this.anchor;
    this.lost = false;
    if (this.cleared) {
      // The screen's rows start over, counting on. Erasing can take the anchor with it.
      this.rows = lost ? [] : this.rows.slice(0, buffer.baseY);
      this.cleared = false;
      lost = false;
    }
    const cursor = buffer.baseY + buffer.cursorY;
    const last = this.lastWritten(this.rows.length);
    // Line feeds end on the last row written, or above the cursor when blank rows follow it. The cursor may also have
    // moved down without any: the last row written is a line at least.
    if (lost) this.numberBack(last, Math.max(this.count + 1, this.cursorNumber + feeds + Math.min(0, last - cursor)));
    else this.numberOn(last);
    this.cursorNumber = this.count + Math.max(0, cursor - last);
    this.placeAnchor(last);
  }

  /**
   * The last row with text on it, or the cursor's when it has moved along it; looked for from `from` down. Below
   * `from`, the row before it.
   * @param {number} from
   */
  lastWritten(from) {
    const buffer = this.term.buffer.normal;
    const cursor = buffer.baseY + buffer.cursorY;
    for (let row = buffer.length - 1; row >= from; row--) {
      if ((row === cursor && buffer.cursorX > 0) || buffer.getLine(row)?.translateToString(true)) return row;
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
    this.cleared = false;
    this.feeds = 0;
    this.cursorNumber = this.count + 1;
  }

  dispose() {
    this.anchor?.dispose();
    for (const s of this.subscriptions) s.dispose();
  }
}
