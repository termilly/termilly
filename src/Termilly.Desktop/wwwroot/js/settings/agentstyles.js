// @ts-check
// Settings › Appearance › Agents: the Chat view's styles, each with a small picture of it, drawn at its size on whole pixels.

import { SETTING_VALUES } from '../constants.js';
import { pictureSeg, seg } from './controls.js';

const { agentStyle, stepGroups } = SETTING_VALUES;

/* The pictures' classes (css/settings.css .seg.pictures): your prompt is strong, steps are ok, bad or live, and a line is an outline. */
const MARGIN = '<path class="live" d="M8 8h10v2h-10z"/><path class="strong" d="M24 8h44v2h-44z"/><path class="bad" d="M10 28h8v2h-8zM82 28h8v2h-8z"/>'
  + '<path d="M6 18h12v2h-12zM24 18h36v2h-36zM82 18h8v2h-8zM24 28h40v2h-40zM24 34h28v2h-28zM24 40h34v2h-34z"/>';
const THREAD = '<path class="line" d="M9.5 9v32"/><path class="strong" d="M7 6h5v5h-5zM20 8h46v2h-46z"/><path class="ok" d="M7 16h5v5h-5z"/>'
  + '<path class="bad" d="M7 26h5v5h-5z"/><path class="live" d="M7 38h5v5h-5z"/><path d="M20 18h38v2h-38zM20 28h42v2h-42zM20 34h28v2h-28zM20 40h34v2h-34z"/>';
const CHAPTERS = '<path class="strong" d="M6 8h40v2h-40zM6 20h48v2h-48z"/><path class="ok" d="M74 7h4v4h-4zM80 7h4v4h-4zM80 19h4v4h-4z"/>'
  + '<path class="bad" d="M86 7h4v4h-4z"/><path class="live" d="M86 19h4v4h-4z"/><path d="M14 30h40v2h-40zM14 38h30v2h-30z"/>';
const TERMINALS = '<path class="strong" d="M50 6h40v2h-40z"/><path class="line" d="M6.5 13.5h83v14h-83zM6.5 32.5h83v10h-83z"/>'
  + '<path class="ok" d="M10 16h4v4h-4z"/><path class="live" d="M10 36h4v4h-4z"/><path d="M18 17h34v2h-34zM10 23h28v2h-28zM18 37h40v2h-40z"/>';

/** The templates have their own palettes. Keep their miniature layouts in the same order as the picker.
 * @type {readonly [string, string, string][]} */
const TEMPLATES = [
  [agentStyle.bubbles, 'Bubbles', '<rect x="38" y="6" width="52" height="10" rx="5" fill="var(--accent)"/><rect x="6" y="20" width="60" height="10" rx="5" fill="var(--muted)"/><rect x="6" y="33" width="37" height="9" rx="4" fill="var(--muted)"/>'],
  [agentStyle.terminal, 'Terminal', '<path class="live" d="M6 6l5 4-5 4v-3l2-1-2-1zM6 36h49v2H6z"/><path class="strong" d="M16 9h67v2H16z"/><path d="M6 20h16v2H6zM27 20h40v2H27zM6 27h16v2H6zM27 27h53v2H27z"/>'],
  [agentStyle.timeline, 'Timeline', '<path class="live" d="M6 5h2v10H6zM12 9h72v2H12z"/><path class="line" d="M9 19v14"/><path class="ok" d="M7 18h4v4H7zM7 27h4v4H7z"/><path d="M16 19h46v2H16zM16 28h56v2H16zM6 38h75v2H6z"/>'],
  [agentStyle.teamThread, 'Team thread', '<circle cx="11" cy="10" r="5" fill="var(--attention)"/><circle cx="11" cy="24" r="5" fill="var(--accent)"/><circle cx="11" cy="38" r="5" fill="var(--ok)"/><path d="M21 9h63v2H21zM21 23h52v2H21zM21 37h60v2H21z"/>'],
  [agentStyle.inlineReview, 'Inline review', '<path class="live" d="M6 7h68v3H6z"/><path d="M6 16h80v2H6z"/><path class="bad" d="M8 26h72v4H8z"/><path class="ok" d="M8 34h76v4H8z"/>'],
  [agentStyle.ledger, 'Change ledger', '<path class="strong" d="M6 7h70v3H6z"/><path d="M6 18h48v2H6zM6 28h48v2H6zM6 38h48v2H6z"/><path class="ok" d="M74 18h16v2H74zM74 28h16v2H74zM74 38h16v2H74z"/>'],
  [agentStyle.newsprint, 'Newsprint', '<path class="strong" d="M6 7h62v2H6zM6 13h84v2H6zM6 21h73v6H6z"/><path d="M6 32h78v2H6zM6 38h58v2H6z"/>'],
  [agentStyle.stickyNotes, 'Sticky notes', '<path class="strong" d="M31 7h58v12H31zM7 24h66v16H7z"/><path class="on" d="M36 11h46v2H36zM12 28h55v2H12zM12 33h41v2H12z"/>'],
  [agentStyle.workflow, 'Workflow', '<path class="strong" d="M6 8h68v2H6zM6 37h80v2H6z"/><path class="live" d="M7 19h8v8H7zM19 22h21v2H19zM44 19h8v8H44zM56 22h21v2H56zM81 19h8v8H81z"/>'],
  [agentStyle.correspondence, 'Correspondence', '<path class="line" d="M6 14h84"/><path d="M6 7h58v2H6zM6 20h83v2H6zM6 26h77v2H6zM6 32h61v2H6z"/><path class="live" d="M6 39h23v2H6z"/>'],
];

/** @param {HTMLElement} element @param {string} style @param {string} colors */
export function applyChatPalette(element, style, colors) {
  const original = colors !== SETTING_VALUES.chatColors.theme && TEMPLATES.some(([id]) => id === style);
  if (!original) delete element.dataset.palette;
  else if (element.dataset.palette !== style) element.dataset.palette = style;
}

/** @type {readonly { style: string, label: string, picture: string }[]} */
export const STYLES = Object.freeze([
  { style: agentStyle.margin, label: 'Margin', picture: MARGIN },
  { style: agentStyle.thread, label: 'Thread', picture: THREAD },
  { style: agentStyle.chapters, label: 'Chapters', picture: CHAPTERS },
  { style: agentStyle.terminals, label: 'Small terminals', picture: TERMINALS },
  ...TEMPLATES.map(([style, label, art]) => ({ style, label, picture: `<g data-palette="${style}"><rect width="96" height="48" fill="var(--surface)"/>${art}</g>` })),
]);

/**
 * A style's picture as a menu row's icon (js/agentviewmenu.js), drawn as Settings draws it.
 * @param {string} picture
 */
export const stylePicture = picture => `<span class="style-pic"><svg viewBox="0 0 96 48" aria-hidden="true">${picture}</svg></span>`;

/** The setting that holds the style, as the Settings controls name it. */
export const STYLE_SETTING = 'agents.viewStyle';

/** The templates' colors: the setting's name (short where its place says what it's about) and what it does. */
export const CHAT_COLORS = Object.freeze({ label: 'Chat template colors', short: 'Template colors', description: 'The first four styles always use the active theme.' });
/** The choice of the templates' colors, bound to its setting. */
export const chatColorChoice = () => seg('agents.chatColors', [[SETTING_VALUES.chatColors.original, 'Original'], [SETTING_VALUES.chatColors.theme, 'Theme']]);

/** How the steps are grouped: its name, what it does, and its choices. */
export const STEP_GROUPS_PICK = Object.freeze({
  key: 'agents.stepGroups', label: 'Agent steps', description: 'How the Chat view groups the steps it shows. Click a group to see them.',
  options: /** @type {Array<[string, string]>} */ ([[stepGroups.between, 'Between the words'], [stepGroups.kinds, 'By kind'], [stepGroups.counts, 'Counts']]),
});
/** That choice, bound to its setting. */
export const stepGroupsChoice = () => seg(STEP_GROUPS_PICK.key, STEP_GROUPS_PICK.options);

/** The choice of a style, bound to its setting. */
export const styleChoice = () => pictureSeg(STYLE_SETTING, STYLES.map(s => [s.style, s.label, s.picture]));
