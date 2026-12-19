// @ts-check
// The Files panel's icons (and the Copy to tree's): a folder, open or closed, and a page with a mark for what kind of
// file it is. Drawn pixel by pixel on the 16px grid, so every edge is a whole pixel; css/fileicons.css colours them
// from the theme, as Line or Quiet (Settings › Appearance › Layout). Which files the Notepad opens is decided here too.

import { ANSI_INDEX, contrast } from './colour.js';

/** What a file is, from its name: each kind has its own mark (and colour, in css/fileicons.css). */
export const FILE_KIND = Object.freeze({
  markdown: 'markdown',
  text: 'text',
  json: 'json',
  config: 'config',
  log: 'log',
  table: 'table',
  code: 'code',
  picture: 'picture',
  archive: 'archive',
  other: 'other',
});

/** Kinds a double click opens in the Notepad; the rest go to the preview. */
/** @type {Set<string>} */
const NOTEPAD_KINDS = new Set([FILE_KIND.markdown, FILE_KIND.text, FILE_KIND.json, FILE_KIND.config, FILE_KIND.log, FILE_KIND.table]);

const EXTENSION_KIND = new Map(Object.entries({
  [FILE_KIND.markdown]: ['md', 'markdown'],
  [FILE_KIND.text]: ['txt', 'text'],
  [FILE_KIND.json]: ['json', 'jsonc'],
  [FILE_KIND.config]: ['yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'env', 'properties', 'editorconfig', 'gitignore', 'gitattributes', 'npmrc'],
  [FILE_KIND.log]: ['log'],
  [FILE_KIND.table]: ['csv', 'tsv'],
  [FILE_KIND.code]: ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'cs', 'csproj', 'py', 'ps1', 'psm1', 'sh', 'bash', 'zsh', 'fish', 'bat', 'cmd',
    'go', 'rs', 'java', 'kt', 'c', 'h', 'cpp', 'hpp', 'rb', 'php', 'swift', 'lua', 'sql', 'html', 'htm', 'css', 'scss', 'xml', 'xaml', 'vue', 'svelte'],
  [FILE_KIND.picture]: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg', 'ico', 'tif', 'tiff', 'heic', 'avif'],
  [FILE_KIND.archive]: ['zip', '7z', 'gz', 'tgz', 'tar', 'rar', 'xz', 'bz2', 'nupkg'],
}).flatMap(([kind, extensions]) => extensions.map(e => [e, kind])));

/** Files with no extension that are text all the same. */
const TEXT_NAMES = new Set(['license', 'licence', 'readme', 'notice', 'authors', 'changelog', 'copying', 'contributors']);

/**
 * A file's kind, from its name (a dot file like .gitignore by the name after its dot).
 * @param {string} name
 */
export function fileKind(name) {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return TEXT_NAMES.has(lower) ? FILE_KIND.text : FILE_KIND.other;
  return /** @type {string} */ (EXTENSION_KIND.get(lower.slice(dot + 1)) ?? FILE_KIND.other);
}

/** @param {string} name */
export const opensInNotepad = name => NOTEPAD_KINDS.has(fileKind(name));

// ---- Their colours ----

/** The terminal colour each kind's mark takes in Line: css/fileicons.css by the --hl-* variable of that colour. */
const MARK_ANSI = Object.freeze({
  [FILE_KIND.markdown]: ANSI_INDEX.blue, [FILE_KIND.json]: ANSI_INDEX.yellow, [FILE_KIND.config]: ANSI_INDEX.magenta,
  [FILE_KIND.table]: ANSI_INDEX.green, [FILE_KIND.code]: ANSI_INDEX.cyan, [FILE_KIND.picture]: ANSI_INDEX.red,
});

/** Below this contrast with the panel a mark hardly shows (WCAG asks 3 of icons; most terminal palettes pass 2). */
const MIN_MARK_CONTRAST = 2;

/** @param {string} kind */
const markVariable = kind => `--file-${kind}`;

/** The variables a theme sets for a mark it can't show in its own colour. */
export const FILE_MARK_VARIABLES = Object.freeze(Object.keys(MARK_ANSI).map(markVariable));

/**
 * The marks whose terminal colour would hardly show on a theme's panels (an imported scheme's colour close to its
 * background), set to its text colour; the others keep their colour from css/fileicons.css.
 * @param {Record<string, string>} ui the theme's interface colours: its panels' (raised) and text
 * @param {string[]} ansi its 16 terminal colours
 * @returns {Record<string, string>}
 */
export const faintFileMarks = (ui, ansi) => Object.fromEntries(Object.entries(MARK_ANSI)
  .filter(([, i]) => contrast(ansi[i], ui.raised) < MIN_MARK_CONTRAST)
  .map(([kind]) => [markVariable(kind), ui.text]));

// ---- The drawings: one letter a pixel ----

/** The grid's side, in pixels: the icons are drawn at the size they're shown. */
export const ICON_SIZE = 16;

/** What each letter is: its class in the SVG (css/fileicons.css colours each). */
export const ICON_PART = Object.freeze({ '#': 'fi-line', x: 'fi-body', l: 'fi-front', m: 'fi-mark' });

const FOLDER = [
  '................', '................', '..####..........', '.#xxxx#.........', '.#xxxxx#######..', '.#xxxxxxxxxxxx#.',
  '.#xxxxxxxxxxxx#.', '.#xxxxxxxxxxxx#.', '.#xxxxxxxxxxxx#.', '.#xxxxxxxxxxxx#.', '.#xxxxxxxxxxxx#.', '.#xxxxxxxxxxxx#.',
  '.#xxxxxxxxxxxx#.', '..############..', '................', '................',
];

/** Open: the back, and the front leaning forward one pixel every two rows. */
const FOLDER_OPEN = [
  '................', '................', '..####..........', '.#xxxx#.........', '.#xxxxx#####....', '.#xxxxxxxxxx#...',
  '.#xxxxxxxxxx#...', '.#xxx###########', '.#xxx#lllllllll#', '.#xx#lllllllll#.', '.#xx#lllllllll#.', '.#x#lllllllll#..',
  '.#x#lllllllll#..', '.############...', '................', '................',
];

/** A page with its corner folded. */
const PAGE = [
  '................', '..########......', '..#xxxxxx##.....', '..#xxxxxx#l#....', '..#xxxxxx#ll#...', '..#xxxxxx#####..',
  '..#xxxxxxxxxx#..', '..#xxxxxxxxxx#..', '..#xxxxxxxxxx#..', '..#xxxxxxxxxx#..', '..#xxxxxxxxxx#..', '..#xxxxxxxxxx#..',
  '..#xxxxxxxxxx#..', '..#xxxxxxxxxx#..', '..############..', '................',
];

/**
 * Each kind's mark on the page: its left column, its top row and its rows.
 * @type {Record<string, [number, number, string[]]>}
 */
const MARKS = {
  // M and a down arrow, as in the Markdown logo.
  [FILE_KIND.markdown]: [3, 8, ['m...m..m.', 'mm.mm..m.', 'm.m.m..m.', 'm...m.mmm', 'm...m..m.']],
  [FILE_KIND.text]: [4, 7, ['mmmmmmmm', '........', 'mmmmmmmm', '........', 'mmmmm...']],
  [FILE_KIND.json]: [4, 8, ['.mm..mm.', '.m....m.', 'm......m', '.m....m.', '.mm..mm.']],
  // key = value lines.
  [FILE_KIND.config]: [4, 7, ['mmm.mmmm', '........', 'mm.mmmmm', '........', 'mmmm.mmm']],
  [FILE_KIND.log]: [4, 7, ['m.mmmmmm', '........', 'm.mmmm..', '........', 'm.mmmmmm']],
  [FILE_KIND.table]: [4, 7, ['mmmmmmm', 'm..m..m', 'mmmmmmm', 'm..m..m', 'mmmmmmm']],
  [FILE_KIND.code]: [4, 8, ['..m..m..', '.m....m.', 'm......m', '.m....m.', '..m..m..']],
  [FILE_KIND.picture]: [4, 7, ['......mm', '......mm', '..m.....', '.mmm..m.', 'mmmmmmmm']],
  // A zip's teeth down from the top, and its pull.
  [FILE_KIND.archive]: [5, 2, ['.m..', 'm...', '.m..', 'm...', '.m..', 'm...', '.m..', '....', 'mmmm', 'm..m', 'mmmm']],
  [FILE_KIND.other]: [0, 0, []],
};

/**
 * A page with a kind's mark on it.
 * @param {string} kind
 */
function pageWith(kind) {
  const grid = PAGE.map(r => [...r]);
  const [left, top, rows] = MARKS[kind];
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') grid[top + y][left + x] = c; }));
  return grid.map(r => r.join(''));
}

/** Every drawing, by name: the folders and a page per kind. */
export const ICON_GRIDS = Object.freeze({
  folder: FOLDER,
  folderOpen: FOLDER_OPEN,
  ...Object.fromEntries(Object.values(FILE_KIND).map(kind => [kind, pageWith(kind)])),
});

/**
 * An SVG of a drawing: a path per part, each run of pixels in a row one rectangle.
 * @param {string[]} grid
 * @param {string} kind its data-kind, which css/fileicons.css colours by
 */
function svgOf(grid, kind) {
  /** @type {Record<string, string>} */
  const paths = {};
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const c = row[x];
      let end = x;
      while (end < row.length && row[end] === c) end++;
      if (c in ICON_PART) paths[c] = `${paths[c] ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`;
      x = end;
    }
  });
  const body = Object.entries(paths).map(([c, d]) => `<path class="${ICON_PART[/** @type {keyof typeof ICON_PART} */ (c)]}" d="${d}"/>`).join('');
  // Quiet colours the marks of the files the Notepad opens (css/fileicons.css).
  const notepad = NOTEPAD_KINDS.has(kind) ? ' opens-in-notepad' : '';
  return `<svg class="file-icon${notepad}" data-kind="${kind}" width="${ICON_SIZE}" height="${ICON_SIZE}" viewBox="0 0 ${ICON_SIZE} ${ICON_SIZE}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}

/** The icons, made once. */
const SVGS = new Map(Object.entries(ICON_GRIDS).map(([name, grid]) => [name, svgOf(grid, name)]));

/** @param {boolean} open */
export const folderIconHtml = open => /** @type {string} */ (SVGS.get(open ? 'folderOpen' : 'folder'));

/** @param {string} name */
export const fileIconHtml = name => /** @type {string} */ (SVGS.get(fileKind(name)));

/**
 * A row's icon.
 * @param {{ name: string, isDirectory: boolean }} entry
 * @param {boolean} [open] a folder's shown open
 */
export const entryIconHtml = (entry, open = false) => (entry.isDirectory ? folderIconHtml(open) : fileIconHtml(entry.name));
