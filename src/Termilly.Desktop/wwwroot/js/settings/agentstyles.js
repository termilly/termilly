// @ts-check
// Settings › Appearance › Agents: the Chat view's styles, each with a small picture of it, drawn at its size on whole pixels.

import { SETTING_VALUES } from '../constants.js';
import { pictureSeg, seg } from './controls.js';

const { agentStyle, stepGroups, codeStep, codeBar } = SETTING_VALUES;

/* The pictures' classes (css/settings.css .seg.pictures): your prompt is strong, steps are ok, bad or live, and a line is an outline. */
const MARGIN = '<path class="live" d="M8 8h10v2h-10z"/><path class="strong" d="M24 8h44v2h-44z"/><path class="bad" d="M10 28h8v2h-8zM82 28h8v2h-8z"/>'
  + '<path d="M6 18h12v2h-12zM24 18h36v2h-36zM82 18h8v2h-8zM24 28h40v2h-40zM24 34h28v2h-28zM24 40h34v2h-34z"/>';
const THREAD = '<path class="line" d="M9.5 9v32"/><path class="strong" d="M7 6h5v5h-5zM20 8h46v2h-46z"/><path class="ok" d="M7 16h5v5h-5z"/>'
  + '<path class="bad" d="M7 26h5v5h-5z"/><path class="live" d="M7 38h5v5h-5z"/><path d="M20 18h38v2h-38zM20 28h42v2h-42zM20 34h28v2h-28zM20 40h34v2h-34z"/>';
const CHAPTERS = '<path class="strong" d="M6 8h40v2h-40zM6 20h48v2h-48z"/><path class="ok" d="M74 7h4v4h-4zM80 7h4v4h-4zM80 19h4v4h-4z"/>'
  + '<path class="bad" d="M86 7h4v4h-4z"/><path class="live" d="M86 19h4v4h-4z"/><path d="M14 30h40v2h-40zM14 38h30v2h-30z"/>';
const TERMINALS = '<path class="strong" d="M50 6h40v2h-40z"/><path class="line" d="M6.5 13.5h83v14h-83zM6.5 32.5h83v10h-83z"/>'
  + '<path class="ok" d="M10 16h4v4h-4z"/><path class="live" d="M10 36h4v4h-4z"/><path d="M18 17h34v2h-34zM10 23h28v2h-28zM18 37h40v2h-40z"/>';

/** @type {readonly { style: string, label: string, picture: string }[]} */
export const STYLES = Object.freeze([
  { style: agentStyle.margin, label: 'Margin', picture: MARGIN },
  { style: agentStyle.thread, label: 'Thread', picture: THREAD },
  { style: agentStyle.chapters, label: 'Chapters', picture: CHAPTERS },
  { style: agentStyle.terminals, label: 'Small terminals', picture: TERMINALS },
]);

/**
 * A style's picture as a menu row's icon (js/agentviewmenu.js), drawn as Settings draws it.
 * @param {string} picture
 */
export const stylePicture = picture => `<span class="style-pic"><svg viewBox="0 0 96 48" aria-hidden="true">${picture}</svg></span>`;

/** The setting that holds the style, as the Settings controls name it. */
export const STYLE_SETTING = 'agents.viewStyle';

/** How the steps are grouped: its name, what it does, and its choices. */
export const STEP_GROUPS_PICK = Object.freeze({
  key: 'agents.stepGroups', label: 'Agent steps', description: 'How the Chat view groups the steps it shows. Click a group to see them.',
  options: /** @type {Array<[string, string]>} */ ([[stepGroups.between, 'Between the words'], [stepGroups.kinds, 'By kind'], [stepGroups.counts, 'Counts']]),
});
/** That choice, bound to its setting. */
export const stepGroupsChoice = () => seg(STEP_GROUPS_PICK.key, STEP_GROUPS_PICK.options);

/** How a reply's code blocks show at first, and how long a collapsed one's title bar is. */
export const CODE_PICKS = Object.freeze([
  {
    key: 'agents.codeStart', label: 'Code in replies', description: 'How code starts in the Chat view. Each block’s own buttons change it.', keywords: 'collapsed card beside script block',
    options: /** @type {Array<[string, string]>} */ ([[codeStep.bar, 'Collapsed'], [codeStep.card, 'As a card'], [codeStep.beside, 'Beside the chat']]),
  },
  {
    key: 'agents.codeBar', label: 'Collapsed code', description: 'How long the bar of collapsed code is.', keywords: 'bar length width small wide frame script block',
    options: /** @type {Array<[string, string]>} */ ([[codeBar.wide, 'Wide bar'], [codeBar.short, 'Small bar'], [codeBar.line, 'No frame']]),
  },
]);
/** One of those choices, bound to its setting. @param {typeof CODE_PICKS[number]} pick */
export const codeChoice = pick => seg(pick.key, pick.options);

/** The choice of a style, bound to its setting. */
export const styleChoice = () => pictureSeg(STYLE_SETTING, STYLES.map(s => [s.style, s.label, s.picture]));
