// @ts-check
// An agent that paints a bar behind its input line (GitHub Copilot's navy) has the terminal's own background there instead.
// As a background, the bar's colour becomes the terminal's default. As a text colour, for the half blocks at the bar's top
// and bottom, the text is hidden: painted in the theme's background they would show on a see-through terminal.

/** xterm's bits (its AttributeData): hidden text, in `fg`, and a background's colour with its kind, in `bg`. */
const INVISIBLE = 0x40000000;
const COLOR_BITS = 0x3ffffff;

/**
 * How the text xterm writes next looks (its AttributeData).
 * @typedef {{ fg: number, bg: number, isFgRGB(): boolean, getFgColor(): number, isBgRGB(): boolean, getBgColor(): number, isInverse(): number, isInvisible(): number }} Look
 */

/**
 * @param {any} term xterm
 * @param {() => readonly number[]} fillsNow the bar's colours (0xrrggbb) of the agent that runs there now; none for other programs
 */
export function wireAgentFills(term, fillsNow) {
  // xterm's own parts: the public API can neither see nor change what comes of a colour sequence.
  const input = term._core._inputHandler;
  /**
   * The colours text was hidden for. The colour stays under it, which tells it from text a program hid, also when a saved cursor
   * brings it back.
   * @type {Set<number>}
   */
  const hidden = new Set();
  term._core.registerCsiHandler({ final: 'm' }, (/** @type {unknown} */ sequence) => {
    /** @type {Look} */
    const look = input._curAttrData;
    // Shown again before xterm reads the sequence, also when the agent is gone by now.
    if (look.isFgRGB() && hidden.has(look.getFgColor())) look.fg &= ~INVISIBLE;
    input.charAttributes(sequence);
    if (!look.isBgRGB() && !look.isFgRGB()) return true;
    const fills = fillsNow();
    if (look.isBgRGB() && fills.includes(look.getBgColor())) look.bg &= ~COLOR_BITS;
    // Inverse, its text colour is the background: hiding the text wouldn't take that away.
    if (look.isFgRGB() && fills.includes(look.getFgColor()) && !look.isInverse() && !look.isInvisible()) {
      hidden.add(look.getFgColor());
      look.fg |= INVISIBLE;
    }
    return true;
  });
}
