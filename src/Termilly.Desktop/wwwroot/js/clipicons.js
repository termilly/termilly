// @ts-check
// The icons of the Clipboard's clips (js/clipboard.js): one for each kind, and for a path what it is. Two-tone, a 1px
// line and a light fill of the same colour (css/clipicons.css), drawn once for the panel and once for menus, each at
// the size it's shown. Every shape fits one of three outlines of the same visual size (wide, tall, round) with the same
// corners. Straight lines lie on half pixels and diagonals go through pixel centres, so they're all equally sharp.

import { CLIP_KIND } from './constants.js';
import { FILE_KIND, fileKind } from './fileicons.js';

/** @typedef {Pick<import('./protocol.js').ClipView, 'kind' | 'text' | 'folder'>} ClipLook what of a clip decides its icon */
/** @typedef {{ body?: string, line?: string, soft?: string, dot?: string }} Drawing its outline, the lines inside, the quieter ones, and what's solid */

/** The drawings, by name (css/clipicons.css colours each by its data-icon): the kinds of clips, and what a path can be. */
export const CLIP_DRAWING = Object.freeze({
  text: CLIP_KIND.text,
  command: CLIP_KIND.command,
  url: CLIP_KIND.url,
  image: CLIP_KIND.image,
  secret: CLIP_KIND.secret,
  folder: 'folder',
  code: 'code',
  file: 'file',
  missing: 'missing',
});

/** The sizes they're drawn at, in pixels: the panel's, and a menu's. */
export const CLIP_ICON_SIZE = Object.freeze({ panel: 20, menu: 16 });

const PANEL_SCREEN = 'M4.5 3.5h11a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z';
const PANEL_PAGE = 'M11.5 2.5h-6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-8z';
const PANEL_FOLD = 'M11.5 2.5v4a1 1 0 0 0 1 1h4';
/** @type {Readonly<Record<string, Drawing>>} */
const PANEL_DRAWINGS = Object.freeze({
  [CLIP_DRAWING.text]: { line: 'M3 4.5h14M3 8.5h14', soft: 'M3 12.5h14M3 16.5h8' },
  [CLIP_DRAWING.command]: { body: PANEL_SCREEN, line: 'M5.5 6.5l3 3-3 3M10 13.5h5' },
  [CLIP_DRAWING.url]: { body: 'M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0z', line: 'M3 7.5h14M3 12.5h14M13.5 10c0 4.1-1.6 7.5-3.5 7.5S6.5 14.1 6.5 10 8.1 2.5 10 2.5s3.5 3.4 3.5 7.5z' },
  [CLIP_DRAWING.image]: { body: PANEL_SCREEN, line: 'M5.5 16.5l6.8-6.8a1 1 0 0 1 1.4 0l3.8 3.8', dot: 'M8 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z' },
  [CLIP_DRAWING.secret]: { body: 'M5.5 8.5h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z', line: 'M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5', dot: 'M9 12.5a1 1 0 0 1 2 0v1a1 1 0 0 1-2 0z' },
  [CLIP_DRAWING.folder]: { body: 'M2.5 5.5a2 2 0 0 1 2-2h3.2a2 2 0 0 1 1.4.6l.8.8a2 2 0 0 0 1.4.6h4.2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z' },
  [CLIP_DRAWING.code]: { body: PANEL_PAGE, line: `${PANEL_FOLD}M8.5 9.5l-3 3 3 3M11.5 9.5l3 3-3 3` },
  [CLIP_DRAWING.file]: { body: PANEL_PAGE, line: `${PANEL_FOLD}M6 10.5h8M6 13.5h8` },
  [CLIP_DRAWING.missing]: { body: PANEL_PAGE, line: `${PANEL_FOLD}M7.5 9.5l5 5M12.5 9.5l-5 5` },
});

const MENU_SCREEN = 'M3.5 2.5h9a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z';
const MENU_PAGE = 'M9.5 1.5h-5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-7z';
const MENU_FOLD = 'M9.5 1.5v3a1 1 0 0 0 1 1h3';
/** @type {Readonly<Record<string, Drawing>>} */
const MENU_DRAWINGS = Object.freeze({
  [CLIP_DRAWING.text]: { line: 'M2 3.5h12M2 6.5h12', soft: 'M2 9.5h12M2 12.5h7' },
  [CLIP_DRAWING.command]: { body: MENU_SCREEN, line: 'M4.5 5.5L7 8l-2.5 2.5M8 10.5h4' },
  [CLIP_DRAWING.url]: { body: 'M14.5 8a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z', line: 'M2 5.5h12M2 10.5h12M10.5 8c0 3.6-1.1 6.5-2.5 6.5S5.5 11.6 5.5 8 6.6 1.5 8 1.5s2.5 2.9 2.5 6.5z' },
  [CLIP_DRAWING.image]: { body: MENU_SCREEN, line: 'M4.5 13.5l5.3-5.3a1 1 0 0 1 1.4 0l3.3 3.3', dot: 'M6 6a1 1 0 1 1-2 0 1 1 0 0 1 2 0z' },
  [CLIP_DRAWING.secret]: { body: 'M4.5 6.5h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z', line: 'M4.5 6.5V5a3.5 3.5 0 0 1 7 0v1.5', dot: 'M7 10a1 1 0 0 1 2 0v1a1 1 0 0 1-2 0z' },
  [CLIP_DRAWING.folder]: { body: 'M1.5 4.5a2 2 0 0 1 2-2h2.7a2 2 0 0 1 1.4.6l.8.8a2 2 0 0 0 1.4.6h2.7a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2z' },
  [CLIP_DRAWING.code]: { body: MENU_PAGE, line: `${MENU_FOLD}M6.5 7.5l-2 2 2 2M9.5 7.5l2 2-2 2` },
  [CLIP_DRAWING.file]: { body: MENU_PAGE, line: `${MENU_FOLD}M5 8.5h6M5 11.5h6` },
  [CLIP_DRAWING.missing]: { body: MENU_PAGE, line: `${MENU_FOLD}M6 8l4 4M10 8l-4 4` },
});

/** Every drawing, by the size it's drawn at. @type {Readonly<Record<number, Readonly<Record<string, Drawing>>>>} */
export const CLIP_DRAWINGS = Object.freeze({ [CLIP_ICON_SIZE.panel]: PANEL_DRAWINGS, [CLIP_ICON_SIZE.menu]: MENU_DRAWINGS });

/** A path clip's path, without the spaces and quotes it was copied with. @param {Pick<ClipLook, 'text'>} clip */
export const clipPath = clip => clip.text.trim().replace(/^["']|["']$/g, '');

/** A path on a network share (\\server\share). */
const NETWORK_PATH = /^\\\\/;
/** A path whose last part has an extension. */
const HAS_EXTENSION = /\.[^\\/.]+$/;

/**
 * Whether a path clip is a folder: as the host found it, null when it isn't on this PC. It doesn't look at network
 * paths (Clipboard.cs IsFolder), so those go by their name: without an extension, a folder.
 * @param {string} path
 * @param {boolean | null} found
 */
const isFolder = (path, found) => (found == null && NETWORK_PATH.test(path) ? !HAS_EXTENSION.test(path) : found);

/**
 * Which drawing a clip gets; a path's says what's there.
 * @param {ClipLook} clip
 * @returns {string} one of CLIP_DRAWING
 */
export function clipDrawing(clip) {
  if (clip.kind !== CLIP_KIND.path) return Object.hasOwn(PANEL_DRAWINGS, clip.kind) ? clip.kind : CLIP_DRAWING.text;
  const path = clipPath(clip);
  const folder = isFolder(path, clip.folder);
  if (folder == null) return CLIP_DRAWING.missing;
  if (folder) return CLIP_DRAWING.folder;
  return fileKind(path) === FILE_KIND.code ? CLIP_DRAWING.code : CLIP_DRAWING.file;
}

/**
 * A clip's icon.
 * @param {ClipLook} clip
 * @param {number} size one of CLIP_ICON_SIZE
 */
export function clipIconHtml(clip, size) {
  const name = clipDrawing(clip);
  const parts = Object.entries(CLIP_DRAWINGS[size][name]).map(([part, d]) => `<path class="ci-${part}" d="${d}"/>`).join('');
  return `<svg class="clip-icon" data-icon="${name}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${parts}</svg>`;
}
