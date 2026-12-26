// @ts-check
// How a level of a font's text is named beside its slider: its brightness (js/textbrightness.js) and its weight
// (js/textweight.js).

const NORMAL = 'Normal';

/** @param {number} level @param {{ less: string, more: string }} words */
export const levelText = (level, { less, more }) => (level === 0 ? NORMAL : `${level < 0 ? less : more} ${Math.abs(level)}`);
