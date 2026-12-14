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

/** The ways a plugin may write a colour (Plugins.cs ColorPattern): #rgb, #rgba, #rrggbb, #rrggbbaa, rgb() and rgba(). */
const SHORT_HEX = /^#([0-9a-f]{3,4})$/i;
const LONG_HEX = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_FUNCTION = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;
const HEX_DIGITS = 2;
const RGB_LENGTH = 6;
/** Where rgba()'s opacity is among RGB_FUNCTION's groups, after red, green and blue. */
const ALPHA_GROUP = 4;

/** @param {number[]} channels red, green and blue, 0 to 255 */
const hexOf = channels => `#${channels.map(v => Math.round(Math.min(CHANNEL_MAX, Math.max(0, v))).toString(HEX).padStart(HEX_DIGITS, '0')).join('')}`;

/**
 * A colour as #rrggbb and how opaque it is (0 to 1), or null for one written another way (a name, a var()).
 * @param {string} colour
 * @returns {{ hex: string, alpha: number } | null}
 */
export function solidOf(colour) {
  const text = (colour ?? '').trim();
  const short = SHORT_HEX.exec(text);
  const long = short ? `#${[...short[1]].map(d => d + d).join('')}` : LONG_HEX.exec(text)?.[0];
  if (long) {
    const alpha = long.length > RGB_LENGTH + 1 ? parseInt(long.slice(RGB_LENGTH + 1), HEX) / CHANNEL_MAX : 1;
    return { hex: long.slice(0, RGB_LENGTH + 1).toLowerCase(), alpha };
  }
  const fn = RGB_FUNCTION.exec(text);
  if (!fn) return null;
  return { hex: hexOf(fn.slice(1, ALPHA_GROUP).map(Number)), alpha: fn[ALPHA_GROUP] === undefined ? 1 : Number(fn[ALPHA_GROUP]) };
}

/**
 * A colour written any way solidOf reads, moved toward a #rrggbb one, keeping how opaque it was: #rrggbb when it was
 * solid, else rgba(). Null when it can't be read.
 * @param {string} colour @param {string} towards #rrggbb @param {number} share of `colour` kept, in percent
 */
export function blendAny(colour, towards, share) {
  const from = solidOf(colour);
  if (!from) return null;
  const mixed = blend(from.hex, towards, share);
  return from.alpha === 1 ? mixed : `rgba(${rgb(mixed).join(', ')}, ${from.alpha})`;
}
