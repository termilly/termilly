// @ts-check
// Settings › Appearance: each choice of the Layout and Text tabs as a small picture of itself, so it shows what it
// does before it's picked (research/mockups/appearance-preview, C). Drawn at their size (96 by 48) on whole pixels:
// rectangles at whole numbers, outlines through pixel middles. A path's class says what it stands for (css/settings.css
// .seg.pictures): none is text; strong, live (the accent), panel (a bar of the window), hover, soft (the accent's
// fill), on (text on the accent), code (a code file's mark); line and ring are outlines in the border's colour and the
// accent's, tick the accent's check mark.

import { SETTING_VALUES } from '../constants.js';
import { APP_LOGO } from '../applogo.js';
import { pictureSeg } from './controls.js';

const { layout, paneNames, menuPick, tabMark, minimalButtons, toolbarStyle, toolbarForm, workspaceLogo, focusChatWidth, focusChatSides, pinnedPrompts, fileIcons, pageColor, sidebarMark, workspaceMark, cursorStyle } = SETTING_VALUES;

/** The terminal's output, beside the sidebar and on its own. */
const OUTPUT_BESIDE = '<path d="M30 14h34v2h-34zM30 20h24v2h-24zM30 26h30v2h-30zM30 32h18v2h-18z"/>';
const OUTPUT_UNDER_DOCK = '<path d="M8 20h34v2h-34zM8 26h24v2h-24zM8 32h30v2h-30zM8 38h18v2h-18z"/>';
const OUTPUT = '<path d="M8 14h34v2h-34zM8 20h24v2h-24zM8 26h30v2h-30zM8 32h18v2h-18z"/>';
/** Normal's title bar and sidebar. */
const NORMAL = '<path class="panel" d="M0 0h96v6h-96zM0 6h22v42h-22z"/><path class="strong" d="M4 11h12v2h-12z"/><path d="M6 17h10v2h-10zM6 23h12v2h-12z"/>';
/** Minimal's strip: the workspace's dot and name. */
const STRIP = '<path class="panel" d="M0 0h96v6h-96z"/><path class="live" d="M4 2h2v2h-2z"/><path class="strong" d="M8 2h16v2h-16z"/>';
const WINDOW = { [layout.normal]: NORMAL + OUTPUT_BESIDE, [layout.minimal]: STRIP + OUTPUT };

/** Minimal's buttons, in its strip or in a dock floating over the terminal (at its top, where it starts). */
const STRIP_BUTTONS = '<path d="M74 2h3v2h-3zM80 2h3v2h-3zM86 2h3v2h-3z"/>';
const DOCK = '<path class="panel" d="M34 9h28v7h-28z"/><path class="line" d="M34.5 9.5h27v6h-27z"/><path d="M39 12h3v2h-3zM46 12h3v2h-3zM53 12h3v2h-3z"/>';
const MINIMAL_BUTTONS = { [minimalButtons.strip]: STRIP + STRIP_BUTTONS + OUTPUT, [minimalButtons.dock]: STRIP + OUTPUT_UNDER_DOCK + DOCK };

/** The hidden title bar as it shows: a bar in the middle, or all of it, over the sidebar and the terminal. */
const SIDE_AND_OUTPUT = '<path class="panel" d="M0 0h22v48h-22z"/><path class="strong" d="M4 17h12v2h-12z"/><path d="M6 23h10v2h-10zM6 29h12v2h-12zM30 20h34v2h-34zM30 26h24v2h-24zM30 32h30v2h-30zM30 38h18v2h-18z"/>';
const TOOLBAR_STYLE = {
  [toolbarStyle.floating]: `${SIDE_AND_OUTPUT}<path class="panel" d="M24 3h48v9h-48z"/><path class="line" d="M24.5 3.5h47v8h-47z"/><path d="M28 7h18v2h-18zM50 7h3v2h-3zM56 7h3v2h-3zM64 7h3v2h-3z"/>`,
  [toolbarStyle.icon]: `${SIDE_AND_OUTPUT}<path class="live" d="M4 4h6v6h-6z"/><path class="panel" d="M4 13h54v9h-54z"/><path class="line" d="M4.5 13.5h53v8h-53z"/><path d="M8 17h18v2h-18zM30 17h3v2h-3zM36 17h3v2h-3zM42 17h3v2h-3zM50 17h3v2h-3z"/>`,
  [toolbarStyle.full]: `${SIDE_AND_OUTPUT}<path class="panel" d="M0 0h96v10h-96z"/><path class="line" d="M0.5 10.5h95"/><path d="M36 4h24v2h-24zM74 4h3v2h-3zM80 4h3v2h-3zM88 4h3v2h-3z"/>`,
};

/** What the logo opens the toolbar as, its buttons as squares: a bar under it, tiles, a drawer in the sidebar, or the window's left edge. */
const LOGO = '<path class="live" d="M4 4h6v6h-6z"/>';
const TILE_ROWS = '<path d="M8 18h4v4h-4zM16 18h4v4h-4zM24 18h4v4h-4zM32 18h4v4h-4zM8 26h4v4h-4zM16 26h4v4h-4zM24 26h4v4h-4zM32 26h4v4h-4z"/>';
const TOOLBAR_FORM = {
  [toolbarForm.bar]: TOOLBAR_STYLE[toolbarStyle.icon],
  [toolbarForm.tiles]: `${SIDE_AND_OUTPUT}${LOGO}<path class="panel" d="M4 13h36v22h-36z"/><path class="line" d="M4.5 13.5h35v21h-35z"/>${TILE_ROWS}`,
  [toolbarForm.drawer]: `${SIDE_AND_OUTPUT}${LOGO}<path class="panel" d="M0 13h22v22h-22z"/><path class="line" d="M0.5 13.5h21v21h-21z"/><path d="M3 18h4v4h-4zM9 18h4v4h-4zM15 18h4v4h-4zM3 26h4v4h-4zM9 26h4v4h-4zM15 26h4v4h-4z"/>`,
  [toolbarForm.panel]: `${SIDE_AND_OUTPUT}<path class="panel" d="M0 0h34v48h-34z"/><path class="line" d="M34.5 0.5v47"/>${LOGO}<path d="M4 16h3v3h-3zM10 16h16v2h-16zM4 23h3v3h-3zM10 23h12v2h-12zM4 30h3v3h-3zM10 30h18v2h-18zM4 37h3v3h-3zM10 37h14v2h-14z"/>`,
};

/** Two terminals side by side, and their names: a line over each, or over the one the mouse is on. */
const TWO = '<path class="line" d="M3.5 9.5h43v35h-43zM49.5 9.5h43v35h-43z"/><path d="M7 20h30v2h-30zM7 26h20v2h-20zM53 20h26v2h-26zM53 26h32v2h-32z"/>';
const NAME_LINES = '<path class="panel" d="M4 10h42v6h-42zM50 10h42v6h-42z"/><path class="strong" d="M7 12h14v2h-14zM53 12h10v2h-10z"/>';
const NAME_HOVER = '<path class="hover" d="M50 10h42v6h-42z"/><path class="strong" d="M53 12h10v2h-10zM80 12v8l2-2 2 3 1-1-2-3h3z"/>';
const PANE_NAMES = { [paneNames.line]: STRIP + TWO + NAME_LINES, [paneNames.hover]: STRIP + TWO + NAME_HOVER };

/** A terminal's tabs over its body, the first on screen, and how each mark draws it: Soft in the ring of a terminal in use. */
const TAB_TEXT = '<path class="strong" d="M8 8h12v2h-12z"/><path d="M30 8h12v2h-12zM50 8h12v2h-12zM10 22h40v2h-40zM10 28h28v2h-28z"/>';
const TAB_MARK = {
  [tabMark.line]: '<path class="line" d="M4.5 13.5h87v30h-87z"/><path class="live" d="M6 12h16v2h-16z"/>' + TAB_TEXT,
  [tabMark.outline]: '<path class="line" d="M4.5 13.5h87v30h-87z"/><path class="ring" d="M4.5 12.5v-7h19v7"/>' + TAB_TEXT,
  [tabMark.joined]: '<path class="ring" d="M4.5 43.5v-38h19v8h68v30z"/>' + TAB_TEXT,
  [tabMark.soft]: '<path class="softring" d="M4.5 43.5v-38h19v8h68v30z"/>' + TAB_TEXT,
};

/** The sidebar: a workspace open on its terminals (the second one yours), and one closed; with its name in the accent. */
const SIDEBAR = '<path class="live" d="M6 6h3v3h-3z"/><path class="strong" d="M12 6h26v2h-26z"/><path d="M18 14h22v2h-22zM18 30h18v2h-18zM12 40h22v2h-22z"/><path class="strong" d="M18 22h28v2h-28z"/><path d="M6 40h3v3h-3z"/>';
const SIDEBAR_NAMED = '<path class="live" d="M6 6h3v3h-3z"/><path class="live" d="M12 6h26v2h-26z"/><path d="M18 14h22v2h-22zM18 30h18v2h-18zM12 40h22v2h-22z"/><path class="strong" d="M18 22h28v2h-28z"/><path d="M6 40h3v3h-3z"/>';
/** Your terminal's row in the accent's fill. */
const YOURS = '<path class="soft" d="M14 19h56v8h-56z"/>';
const SIDEBAR_MARK = {
  [sidebarMark.terminal]: YOURS + SIDEBAR,
  [sidebarMark.row]: '<path class="hover" d="M0 19h96v8h-96z"/><path class="live" d="M0 19h2v8h-2z"/>' + SIDEBAR,
  [sidebarMark.block]: '<path class="hover" d="M3 3h70v32h-70z"/>' + YOURS + SIDEBAR,
  [sidebarMark.bar]: '<path class="live" d="M14 20h2v6h-2z"/>' + SIDEBAR,
};
const WORKSPACE_MARK = {
  [workspaceMark.soft]: '<path class="softer" d="M3 3h70v8h-70z"/>' + YOURS + SIDEBAR,
  [workspaceMark.name]: YOURS + SIDEBAR_NAMED,
  [workspaceMark.normal]: YOURS + SIDEBAR,
};

/**
 * The Files panel's rows: a folder, a text file and a code file, each file with its kind's mark. Line: the folder in
 * the accent and each mark in its kind's colour; Quiet: all grey but the text file's mark, in the accent
 * (css/fileicons.css).
 */
const FOLDER = 'M6.5 8.5h3l1 1h4v6h-8z';
const TEXT_FILE = '<path class="line" d="M6.5 20.5h6l2 2v6h-8z"/>';
const TEXT_MARK = 'M8 24h4v2h-4z';
const CODE_FILE = '<path class="line" d="M6.5 32.5h6l2 2v6h-8z"/>';
const CODE_MARK = 'M8 36h4v2h-4z';
const FILE_NAMES = '<path d="M20 11h20v2h-20zM20 24h30v2h-30zM20 36h24v2h-24z"/>';
const FILE_ICONS = {
  [fileIcons.line]: `<path class="ring" d="${FOLDER}"/>${TEXT_FILE}<path class="text" d="${TEXT_MARK}"/>${CODE_FILE}<path class="code" d="${CODE_MARK}"/>${FILE_NAMES}`,
  [fileIcons.quiet]: `<path class="line" d="${FOLDER}"/>${TEXT_FILE}<path class="live" d="${TEXT_MARK}"/>${CODE_FILE}<path d="${CODE_MARK}"/>${FILE_NAMES}`,
};

/** A menu, its second item the one chosen: a check at its end (where a menu without icons puts it), or its row in the accent's fill or the accent. */
const MENU = '<path class="panel" d="M10 4h60v40h-60z"/><path class="line" d="M10.5 4.5h59v39h-59z"/>' + '<path d="M22 12h30v2h-30zM22 32h26v2h-26z"/>';
const CHOSEN = 'M22 22h34v2h-34z';
const CHOSEN_ROW = 'M13 18h54v10h-54z';
const MENU_PICK = {
  [menuPick.check]: `${MENU}<path class="tick" d="M59.5 22.5l2 2 3.5-4"/><path class="strong" d="${CHOSEN}"/>`,
  [menuPick.soft]: `${MENU}<path class="soft" d="${CHOSEN_ROW}"/><path class="strong" d="${CHOSEN}"/>`,
  [menuPick.solid]: `${MENU}<path class="live" d="${CHOSEN_ROW}"/><path class="on" d="${CHOSEN}"/>`,
};

/** A prompt with the cursor after it, larger than life. */
const PROMPT = '<path d="M8 20h4v6h-4zM16 20h12v6h-12zM32 20h16v6h-16z"/>';
const CURSOR = {
  [cursorStyle.bar]: `${PROMPT}<path class="strong" d="M52 18h2v10h-2z"/>`,
  [cursorStyle.block]: `${PROMPT}<path class="strong" d="M52 18h7v10h-7z"/>`,
  [cursorStyle.underline]: `${PROMPT}<path class="strong" d="M52 27h7v2h-7z"/>`,
};

/** The line heights offered, and each one's lines of text, as far apart as it sets them. */
export const LINE_HEIGHTS = Object.freeze(/** @type {Array<[string, string, string]>} */ ([
  ['1', '1.0', '<path d="M8 6h60v2h-60zM8 10h44v2h-44zM8 14h52v2h-52zM8 18h36v2h-36zM8 22h56v2h-56zM8 26h40v2h-40z"/>'],
  ['1.2', '1.2', '<path d="M8 6h60v2h-60zM8 11h44v2h-44zM8 16h52v2h-52zM8 21h36v2h-36zM8 26h56v2h-56zM8 31h40v2h-40z"/>'],
  ['1.4', '1.4', '<path d="M8 6h60v2h-60zM8 12h44v2h-44zM8 18h52v2h-52zM8 24h36v2h-36zM8 30h56v2h-56zM8 36h40v2h-40z"/>'],
  ['1.6', '1.6', '<path d="M8 6h60v2h-60zM8 13h44v2h-44zM8 20h52v2h-52zM8 27h36v2h-36zM8 34h56v2h-56zM8 41h40v2h-40z"/>'],
]));
const LINE_HEIGHT = Object.fromEntries(LINE_HEIGHTS.map(([value, , picture]) => [value, picture]));

/** Every picture, by its setting and value. @type {Readonly<Record<string, Record<string, string>>>} */
export const PICTURES = Object.freeze({
  'interface.layout': WINDOW,
  'interface.minimalButtons': MINIMAL_BUTTONS,
  'interface.toolbarStyle': TOOLBAR_STYLE,
  'interface.toolbarForm': TOOLBAR_FORM,
  'interface.paneNames': PANE_NAMES,
  'interface.tabMark': TAB_MARK,
  'interface.sidebarMark': SIDEBAR_MARK,
  'interface.workspaceMark': WORKSPACE_MARK,
  'interface.fileIcons': FILE_ICONS,
  'interface.menuPick': MENU_PICK,
  'terminal.cursorStyle': CURSOR,
  'terminal.lineHeight': LINE_HEIGHT,
});

/**
 * A setting's choices as pictures. Options: [value, label].
 * @param {string} key
 * @param {Array<[string, string]>} options
 */
export const pictureChoice = (key, options) => pictureSeg(key, options.map(([value, label]) => [value, label, PICTURES[key][value]]));

/** The two layouts, by the names the user sees. */
export const LAYOUT_OPTIONS = /** @type {Array<[string, string]>} */ ([[layout.normal, 'Normal'], [layout.minimal, 'Minimal']]);

/** How the hidden title bar shows: its name, what it does, and its choices. */
export const TOOLBAR_STYLE_PICK = Object.freeze({
  key: 'interface.toolbarStyle', label: 'Toolbar style', needs: 'interface.hideTitleBar',
  description: 'Floating and Full width show at the top edge. Workspace icon opens from the logo in the Workspaces bar.',
  options: /** @type {Array<[string, string]>} */ ([[toolbarStyle.floating, 'Floating'], [toolbarStyle.full, 'Full width'], [toolbarStyle.icon, 'Workspace icon']]),
});

/** What the logo opens the toolbar as: its name, what it does, and its choices. */
export const TOOLBAR_FORM_PICK = Object.freeze({
  key: 'interface.toolbarForm', label: 'Toolbar shape', needs: `${TOOLBAR_STYLE_PICK.needs},${TOOLBAR_STYLE_PICK.key}=${toolbarStyle.icon}`,
  description: 'What a click on the logo opens, with Workspace icon.',
  options: /** @type {Array<[string, string]>} */ ([[toolbarForm.bar, 'Bar'], [toolbarForm.tiles, 'Tiles'], [toolbarForm.drawer, 'Drawer'], [toolbarForm.panel, 'Panel']]),
});

/** The colours of the logo in the Workspaces bar: its name, what it does, and its choices. */
export const WORKSPACE_LOGO_PICK = Object.freeze({
  key: 'interface.workspaceLogo', label: 'Workspace logo', needs: TOOLBAR_FORM_PICK.needs,
  description: 'The logo in the Workspaces bar: as drawn, or in the theme’s colours.',
  options: /** @type {Array<[string, string]>} */ ([[workspaceLogo.original, 'As drawn'], [workspaceLogo.accent, 'Accent'], [workspaceLogo.text, 'Text'],
    [workspaceLogo.muted, 'Muted'], [workspaceLogo.raisedAccent, 'Accent letters'], [workspaceLogo.raisedText, 'Text letters']]),
});
/** That choice, bound to its setting: the logo in each of its colours (css/titlebarhover.css), named when pointed at. */
export const workspaceLogoChoice = () => `<span class="seg" data-icon-choice data-setting="${WORKSPACE_LOGO_PICK.key}">${WORKSPACE_LOGO_PICK.options.map(([value, label]) =>
  `<button class="logo-choice" data-value="${value}" data-workspace-logo="${value}" title="${label}" aria-label="${label}">${APP_LOGO}</button>`).join('')}</span>`;

/** How wide a chat is in Focus: its name, what it does, and its choices. */
export const FOCUS_WIDTH_PICK = Object.freeze({
  key: 'interface.focusChatWidth', label: 'Chat width in Focus',
  description: 'The chat stays in the middle of the window.',
  options: /** @type {Array<[string, string]>} */ ([[focusChatWidth.narrow, 'Narrow'], [focusChatWidth.normal, 'Normal'], [focusChatWidth.wide, 'Wide']]),
});

/** What is behind a page with no terminals on it: its name, what it does, and its choices. Minimal has the lines' colour. */
export const PAGE_COLOR_PICK = Object.freeze({
  key: 'interface.pageColor', label: 'Page colour', needs: `interface.layout=${layout.normal}`,
  description: 'Behind an empty workspace, New workspace and a chat in Focus: the window’s colour, or that of the lines between panels.',
  options: /** @type {Array<[string, string]>} */ ([[pageColor.window, 'Window'], [pageColor.lines, 'Lines']]),
});

/** What stands beside a chat in Agentic until the user changes it; in Focus each terminal has its own: its name, what it does, and its choices. */
export const FOCUS_SIDES_PICK = Object.freeze({
  key: 'interface.focusChatSides', label: 'Beside the chat in Agentic',
  description: 'Shows when the window has room for it.',
  options: /** @type {Array<[string, string]>} */ ([[focusChatSides.none, 'None'], [focusChatSides.contents, 'Contents'], [focusChatSides.edges, 'Quiet edges']]),
});

/** How the prompts pinned beside a chat in Focus show: its name, what it does, and its choices. */
export const PINNED_PROMPTS_PICK = Object.freeze({
  key: 'interface.pinnedPrompts', label: 'Pinned prompts in Focus',
  description: 'Prompts sent to a new worktree that you pin beside the chat. Live shows the agent’s last steps.',
  options: /** @type {Array<[string, string]>} */ ([[pinnedPrompts.card, 'Small card'], [pinnedPrompts.live, 'Live']]),
});

/** The cursor's styles. */
export const cursorChoice = () => pictureChoice('terminal.cursorStyle', [[cursorStyle.bar, 'Bar'], [cursorStyle.block, 'Block'], [cursorStyle.underline, 'Underline']]);
/** The line heights. */
export const lineHeightChoice = () => pictureChoice('terminal.lineHeight', LINE_HEIGHTS.map(([value, label]) => [value, label]));
