// @ts-check
// Colour arithmetic for #rrggbb colours: their channels, luminance and contrast (WCAG), and where a theme's colours sit
// in a terminal's 16 ANSI colours. Pure, for the themes (js/themes.js) and the file icons (js/fileicons.js).

/** A #rrggbb colour's digits are hexadecimal, and each channel goes up to 255. */
export const HEX = 16;
const CHANNEL_MAX = 255;
/** sRGB's transfer curve (WCAG's relative luminance): linear below the knee, else a gamma curve. */
const SRGB = Object.freeze({ knee: 0.03928, linearSlope: 12.92, offset: 0.055, scale: 1.055, gamma: 2.4 });
/** How much red, green and blue each add to luminance. */
const LUMA = Object.freeze({ red: 0.2126, green: 0.7152, blue: 0.0722 });
/** WCAG's contrast ratio adds this to both luminances. */
const CONTRAST_FLARE = 0.05;

/** Where the colours a theme's variables are worked out from sit in its 16 ANSI colours. */
export const ANSI_INDEX = Object.freeze({ red: 1, green: 2, yellow: 3, blue: 4, magenta: 5, cyan: 6, brightBlue: 12 });

/** @param {string} hex #rrggbb */
export const rgb = hex => (hex.match(/[0-9a-f]{2}/gi) ?? []).map(h => parseInt(h, HEX));

/**
 * A colour's relative luminance (WCAG): 0 for black to 1 for white.
 * @param {string} hex
 */
export function luminance(hex) {
  const [r, g, b] = rgb(hex).map(v => {
    v /= CHANNEL_MAX;
    return v <= SRGB.knee ? v / SRGB.linearSlope : ((v + SRGB.offset) / SRGB.scale) ** SRGB.gamma;
  });
  return LUMA.red * r + LUMA.green * g + LUMA.blue * b;
}

/**
 * WCAG's contrast ratio of two colours: 1 for the same, 21 for black on white.
 * @param {string} a @param {string} b
 */
export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + CONTRAST_FLARE) / (dark + CONTRAST_FLARE);
}

const PERCENT = 100;

/**
 * Two #rrggbb colours mixed, as #rrggbb (the host's window needs plain colours).
 * @param {string} a @param {string} b @param {number} share of `a`, in percent
 */
export const blend = (a, b, share) => {
  const other = rgb(b);
  return `#${rgb(a).map((v, i) => Math.round((v * share + other[i] * (PERCENT - share)) / PERCENT).toString(HEX).padStart(2, '0')).join('')}`;
};

/**
 * A colour moved towards another until it reads on a background, no further than it has to, and at most all the way.
 * @param {string} hex @param {string} towards @param {string} back @param {number} ratio the contrast it needs
 */
export function readable(hex, towards, back, ratio) {
  for (let share = 0; share < PERCENT; share++) {
    const moved = blend(towards, hex, share);
    if (contrast(moved, back) >= ratio) return moved;
  }
  return towards;
}
