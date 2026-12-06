// @ts-check
// Which themes the Quick bar's theme picker lists (js/themepicker.js), what each says under its name, and whether its
// Background tab changed anything: no page parts here, so it's tested on
// its own.

/** @typedef {{ id: string, name: string, base: string, like?: string, imported?: boolean }} ListedTheme */

/** The picker's filter: every theme, or only dark or light ones (a theme's base, js/themes.js THEME_BASE). */
export const THEME_FILTER = Object.freeze({ all: 'all', dark: 'dark', light: 'light' });
export const THEME_FILTER_LABEL = Object.freeze({ [THEME_FILTER.all]: 'All', [THEME_FILTER.dark]: 'Dark', [THEME_FILTER.light]: 'Light' });
const IMPORTED_NOTE = 'Imported';
/** The theme search's placeholder, here and in Settings. */
export const SEARCH_LABEL = 'Search themes';

/**
 * The themes the filter and the search keep, in their order: found by name or by the well-known scheme they're like.
 * @template {ListedTheme} T
 * @param {T[]} themes
 * @param {string} filter a THEME_FILTER
 * @param {string} query
 * @returns {T[]}
 */
export function shownThemes(themes, filter, query) {
  const words = query.trim().toLowerCase();
  return themes.filter(t => (filter === THEME_FILTER.all || t.base === filter)
    && `${t.name} ${t.like ?? ''}`.toLowerCase().includes(words));
}

/**
 * What a theme says under its name: the scheme it's like, that it's imported, else whether it's dark or light.
 * @param {ListedTheme} t
 */
export function themeNote(t) {
  if (t.like) return `like ${t.like}`;
  if (t.imported) return IMPORTED_NOTE;
  return /** @type {Record<string, string>} */ (THEME_FILTER_LABEL)[t.base] ?? '';
}

/**
 * Whether the background settings differ from those the picker opened on: any setting, in whatever order they're kept.
 * @param {object} opened
 * @param {object} now
 */
export function backgroundChanged(opened, now) {
  const was = /** @type {Record<string, unknown>} */ (opened), is = /** @type {Record<string, unknown>} */ (now);
  const keys = new Set([...Object.keys(was), ...Object.keys(is)]);
  return [...keys].some(key => was[key] !== is[key]);
}

/**
 * The theme Up (-1) or Down (1) goes to in the list shown: the next one from the theme on, staying put at an end; with
 * the theme on not in the list (filtered or searched out), the first, or the last for Up. Null for an empty list.
 * @param {string[]} ids the themes shown, in order
 * @param {string} on the theme on screen
 * @param {number} step
 */
export function stepTheme(ids, on, step) {
  if (!ids.length) return null;
  const at = ids.indexOf(on);
  if (at < 0) return step < 0 ? ids[ids.length - 1] : ids[0];
  return ids[Math.max(0, Math.min(ids.length - 1, at + step))];
}
