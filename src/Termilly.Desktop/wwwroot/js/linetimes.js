// @ts-check
// When each line of a terminal's output arrived and its number, counted from the terminal's start, for the column
// left of its output (lineinfo.js). Kept per row of xterm's normal buffer: rows a long line wraps onto have none, as
// in an editor. Lines dropped off the top of the scrollback, a resize (xterm rewraps the rows) and a cleared screen
// keep the rest with their text. A full-screen program's screen (vim, less) isn't counted. More output at once than
// the scrollback holds drops every row known: the lines that came are then counted by their line feeds.

/** @typedef {{ at: number, number: number }} LineTime */

/** CSI J's erase modes that clear the screen or the scrollback: what comes after them is new. */
const ERASE_ALL = 2;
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
    /** The last number given. */
    this.count = 0;
    /** The number of the line the cursor was on at the last look. */
    this.cursorNumber = 1;
    /** Line feeds since the last look. */
    this.feeds = 0;
    this.cleared = false;
    /** @type {any} xterm's marker on the cursor's row: it moves up as lines drop off the top, and with a rewrap. */
    this.anchor = null;
    /** The row the anchor was put on. */
    this.anchorRow = 0;
    this.subscriptions = [
      term.onWriteParsed(() => this.written()),
      term.onResize(() => this.resized()),
      term.onLineFeed(() => { if (term.buffer.active === term.buffer.normal) this.feeds++; }),
      term.parser.registerCsiHandler({ final: 'J' }, (/** @type {number[]} */ params) => {
        if (params[0] === ERASE_ALL || params[0] === ERASE_SCROLLBACK) this.cleared = true;
        return false; // xterm still erases
      }),
    ];
  }

  /**
   * The line at a row of the normal buffer: when it arrived and its number; null for a row a line wrapped onto, or
   * one not written yet.
   * @param {number} row
   */
  lineAt(row) {
    return this.rows[row] ?? null;
  }

  /** Output was parsed: rows written since get their time and number; the cursor's row once something is on it. */
  written() {
    const buffer = this.term.buffer.normal;
    if (this.term.buffer.active !== buffer) return; // a full-screen program's own screen
    const feeds = this.feeds;
    this.feeds = 0;
    let lost = this.dropTrimmed();
    if (this.cleared) {
      // The screen's rows start over, counting on. Erasing the scrollback (CSI 3J) takes the anchor with it.
      this.cleared = false;
      this.rows = lost ? [] : this.rows.slice(0, buffer.baseY);
      lost = false;
    }
    const cursor = buffer.baseY + buffer.cursorY;
    const last = buffer.cursorX > 0 || buffer.getLine(cursor)?.translateToString(true) ? cursor : cursor - 1;
    if (lost) this.numberBack(last, this.cursorNumber + feeds - (cursor - last));
    else this.numberOn(last);
    this.cursorNumber = this.rows.length > cursor ? this.count : this.count + 1;
    this.placeAnchor(cursor);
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
   * Numbers every row from `last` up to the top, `number` being the last's line's.
   * @param {number} last
   * @param {number} number
   */
  numberBack(last, number) {
    const at = this.now();
    const buffer = this.term.buffer.normal;
    this.count = number;
    this.rows = new Array(Math.max(0, last + 1)).fill(null);
    for (let row = last; row >= 0; row--) {
      if (!buffer.getLine(row)?.isWrapped) this.rows[row] = { at, number: number-- };
    }
  }

  /**
   * Puts the anchor on the row the cursor's line starts on: a row a line wraps onto goes when a wider terminal joins
   * it back up, and its markers with it.
   * @param {number} cursor The cursor's row.
   */
  placeAnchor(cursor) {
    const start = this.lineStart(cursor);
    this.anchor?.dispose();
    this.anchor = this.term.registerMarker(start - cursor);
    this.anchorRow = start;
  }

  /**
   * The row a line starts on, from any of its rows.
   * @param {number} row
   */
  lineStart(row) {
    const buffer = this.term.buffer.normal;
    let start = row;
    while (start > 0 && buffer.getLine(start)?.isWrapped) start--;
    return start;
  }

  /** xterm rewrapped its rows for a new width: the lines are matched up again, from the cursor's line up. */
  resized() {
    if (!this.anchor || this.anchor.isDisposed) return;
    const buffer = this.term.buffer.normal;
    // From the cursor: xterm misplaces markers when a narrower terminal also drops lines off the top.
    const cursor = buffer.baseY + buffer.cursorY;
    const start = this.lineStart(cursor);
    const lines = this.rows.slice(0, this.anchorRow + 1).filter(Boolean);
    /** @type {(LineTime | null)[]} */
    const rows = new Array(start + (this.rows.length > this.anchorRow ? 1 : 0)).fill(null);
    for (let row = rows.length - 1; row >= 0 && lines.length; row--) {
      if (!buffer.getLine(row)?.isWrapped) rows[row] = lines.pop() ?? null;
    }
    this.rows = rows; // the cursor's line's rows below its start are numbered at the next look
    this.placeAnchor(cursor);
  }

  /** Drops the rows that dropped off the top of the scrollback (or a cleared scrollback) since the last look. True: all did, or none were known. */
  dropTrimmed() {
    if (!this.anchor) return true; // the first output: it may hold more than the scrollback
    if (this.anchor.isDisposed) return true;
    const dropped = this.anchorRow - this.anchor.line;
    if (dropped > 0) this.rows.splice(0, dropped);
    return false;
  }

  dispose() {
    this.anchor?.dispose();
    for (const s of this.subscriptions) s.dispose();
  }
}
