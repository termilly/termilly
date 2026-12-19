// @ts-check
// Settings › Appearance › Background: how see-through the window is and what shows through it, and a picture behind
// the terminals or the whole window (js/backgrounds.js shows them; the host makes the window see-through).

import { request } from '../host.js';
import { PAGE } from '../protocol.js';
import { getSetting } from '../store.js';
import { setSetting } from '../preferences.js';
import { ICONS, escapeHtml } from '../ui.js';
import { row, seg, swatchChoice, toggle, group, slider, greyOut } from './controls.js';
import { SECTION, redraw, body } from './page.js';
import { BACKGROUND } from '../constants.js';
import { targetOf, showError } from '../dom.js';
import { effects, pictureUrl, GRADIENT_COLOR_VAR } from '../backgrounds.js';

const { effect: EFFECT, opacity: OPACITY, fit: FIT, dim: DIM, blur: BLUR, behind: BEHIND, gradientColor: GRADIENT_COLOR } = BACKGROUND;

/**
 * Each effect's name in the choice.
 * @type {Readonly<Record<string, string>>}
 */
const EFFECT_LABEL = Object.freeze({ [EFFECT.none]: 'None', [EFFECT.blur]: 'Blur', [EFFECT.acrylic]: 'Acrylic' });
const PICTURE_SETTING = 'background.picture';
/** Theme gradient covers the whole window, so neither the desktop nor a picture shows: their rows wait while it's on. */
const NO_GRADIENT = '!background.themeGradient';
const PERCENT = '%';
const PIXELS = 'px';
/** The rows of what shows the desktop through the window. */
const SEE_THROUGH_SETTINGS = Object.freeze(['background.opacity', 'background.effect', 'background.solidTerminals']);
/** The picture row's buttons, and where an error picking one shows. */
const CHOOSE = '[data-background-choose]';
const REMOVE = '[data-background-remove]';
const PICTURE_ERROR = '.bg-error';

/** The picture chosen: a small copy of it, or a dashed empty box. */
function pictureControl() {
  const picture = getSetting(PICTURE_SETTING);
  const thumb = picture
    ? `<span class="bg-thumb" style="background-image:url(&quot;${escapeHtml(pictureUrl(picture))}&quot;)"></span>`
    : '<span class="bg-thumb empty"></span>';
  return `<div class="bg-picture">${thumb}<button class="btn" data-background-choose>Choose picture</button>${picture ? '<button class="btn" data-background-remove>Remove</button>' : ''}</div>
    <p class="set-desc bg-error" hidden></p>`;
}

/**
 * Copies a picture the user picks into Termilly's backgrounds; an error says why it couldn't, under the picture row in
 * `root`. True once the picture is set.
 * @param {ParentNode} root
 */
async function choosePicture(root) {
  const reply = await request(PAGE.backgroundPick, {});
  if (reply.error) {
    const error = root.querySelector(PICTURE_ERROR);
    if (error instanceof HTMLElement) showError(error, reply.error);
    return false;
  }
  if (!reply.picture) return false; // cancelled
  setSetting(PICTURE_SETTING, reply.picture);
  return true;
}

/**
 * The picture row's buttons, wherever Background's rows are (Settings, the Quick bar's theme picker): Choose picture or
 * Remove. True when the click was one of them; `changed` runs once the picture changed, to draw the rows again.
 * @param {Element} target
 * @param {ParentNode} root where the rows are
 * @param {() => void} changed
 */
export function pictureClick(target, root, changed) {
  if (target.closest(CHOOSE)) {
    choosePicture(root).then(set => { if (set) changed(); });
    return true;
  }
  if (!target.closest(REMOVE)) return false;
  setSetting(PICTURE_SETTING, null);
  changed();
  return true;
}

/**
 * A picture behind the whole window covers the desktop, so the see-through rows wait while there is one (behind the
 * terminals it doesn't: the desktop still shows around them). Theme gradient greys them out by itself (their needs).
 * @param {HTMLElement} body
 */
export function syncSeeThrough(body) {
  if (!getSetting(PICTURE_SETTING) || getSetting('background.behind') !== BEHIND.window) return;
  for (const key of SEE_THROUGH_SETTINGS) {
    const row = body.querySelector(`[data-setting="${key}"], [data-range-setting="${key}"]`)?.closest('[data-needs]'); // its row, in Settings or the theme picker
    if (row instanceof HTMLElement) greyOut(row, true);
  }
}

/**
 * Each theme colour's name in the gradient's colour choices.
 * @type {Readonly<Record<string, string>>}
 */
const GRADIENT_COLOR_LABEL = Object.freeze({
  [GRADIENT_COLOR.accent]: 'Accent', [GRADIENT_COLOR.background]: 'Background', [GRADIENT_COLOR.surface]: 'Panels',
  [GRADIENT_COLOR.text]: 'Text', [GRADIENT_COLOR.muted]: 'Muted text', [GRADIENT_COLOR.red]: 'Red',
  [GRADIENT_COLOR.yellow]: 'Yellow', [GRADIENT_COLOR.green]: 'Green', [GRADIENT_COLOR.cyan]: 'Cyan',
  [GRADIENT_COLOR.blue]: 'Blue', [GRADIENT_COLOR.magenta]: 'Magenta',
});
/** The gradient's colour rows only matter while it's on. */
const WITH_GRADIENT = 'background.themeGradient';
const GRADIENT_KEYWORDS = 'gradient colour color glow theme accent';

/** The colours offered; the terminal ones aren't, but one already set (Second glow's magenta by default) still shows. */
const PICKABLE = new Set(/** @type {string[]} */ ([GRADIENT_COLOR.accent, GRADIENT_COLOR.background, GRADIENT_COLOR.surface, GRADIENT_COLOR.text, GRADIENT_COLOR.muted]));

/** @param {string} key */
const gradientColors = key => swatchChoice(key,
  GRADIENT_COLOR.all.filter(c => PICKABLE.has(c) || c === getSetting(key))
    .map(c => [c, GRADIENT_COLOR_LABEL[c] ?? c, `var(${GRADIENT_COLOR_VAR[c]})`]));

/**
 * One of Background's options: its name, what it does, its control, the other words the search finds it by, and the
 * switch it depends on (controls.js row).
 * @typedef {{ label: string, description: string, control: string, keywords: string, needs?: string }} BackgroundOption
 */
/**
 * An option as written below: its control made when it's shown (it shows the settings as they are then), and whether
 * this system offers it.
 * @typedef {{ label: string, description: string, control: () => string, keywords: string, needs?: string,
 *   shows?: () => boolean }} BackgroundOptionSpec
 */

/** @type {ReadonlyArray<{ heading: string, options: BackgroundOptionSpec[] }>} */
const BACKGROUND_GROUPS = Object.freeze([
  { heading: 'Window', options: [
    { label: 'Theme gradient', description: 'Frosted glass over the theme\'s colours.', control: () => toggle('background.themeGradient'), keywords: 'gradient glow glass frosted theme colours colors' },
    // Theme gradient's three colours, each picked from the theme's own.
    { label: 'Glow', description: 'Top left.', control: () => gradientColors('background.gradientGlow'), keywords: GRADIENT_KEYWORDS, needs: WITH_GRADIENT },
    { label: 'Base', description: 'Underneath, darkened.', control: () => gradientColors('background.gradientBase'), keywords: GRADIENT_KEYWORDS, needs: WITH_GRADIENT },
    { label: 'Second glow', description: 'Bottom right.', control: () => gradientColors('background.gradientSecondGlow'), keywords: GRADIENT_KEYWORDS, needs: WITH_GRADIENT },
    { label: 'Opacity', description: 'Below 100%, the desktop shows through.', control: () => slider('background.opacity', OPACITY, PERCENT, 'Opacity'), keywords: 'transparent transparency see-through translucent opacity alpha', needs: NO_GRADIENT },
    // Only the effects this system has, if any beyond plain see-through.
    { label: 'Effect', description: 'What shows through.', control: () => seg('background.effect', effects().map(e => [e, EFFECT_LABEL[e] ?? e]), { firstIfNone: true }), keywords: 'blur acrylic vibrancy glass frosted', needs: NO_GRADIENT, shows: () => effects().length > 1 },
    { label: 'Solid terminals', description: 'Only the window around them shows through.', control: () => toggle('background.solidTerminals'), keywords: 'terminal solid opaque', needs: NO_GRADIENT },
  ] },
  { heading: 'Picture', options: [
    { label: 'Picture', description: 'Behind the terminals or the whole window.', control: pictureControl, keywords: 'background image picture wallpaper photo', needs: NO_GRADIENT },
    { label: 'Fit', description: '', control: () => seg('background.fit', [[FIT.fill, 'Fill'], [FIT.contain, 'Fit'], [FIT.center, 'Center'], [FIT.tile, 'Tile']]), keywords: 'picture fill stretch tile center', needs: NO_GRADIENT },
    { label: 'Dim', description: 'Keeps text readable.', control: () => slider('background.dim', DIM, PERCENT, 'Dim'), keywords: 'picture dim darken shade', needs: NO_GRADIENT },
    { label: 'Blur', description: '', control: () => slider('background.blur', BLUR, PIXELS, 'Blur'), keywords: 'picture blur soften', needs: NO_GRADIENT },
    { label: 'Show behind', description: '', control: () => seg('background.behind', [[BEHIND.terminals, 'Terminals'], [BEHIND.window, 'Whole window']]), keywords: 'picture behind window terminals', needs: NO_GRADIENT },
  ] },
]);

/**
 * Background's options in their groups, as they are now: one list, shown as Settings' rows and in the Quick bar's theme
 * picker (js/themepickerbg.js).
 * @returns {Array<{ heading: string, options: BackgroundOption[] }>}
 */
export const backgroundGroups = () => BACKGROUND_GROUPS.map(g => ({
  heading: g.heading,
  options: g.options.filter(o => o.shows?.() ?? true).map(o => ({ label: o.label, description: o.description, control: o.control(), keywords: o.keywords, needs: o.needs })),
}));

/** @param {BackgroundOption} o */
const asRow = o => row(o.label, o.description, o.control, { keywords: o.keywords, needs: o.needs });

/** @type {import('./page.js').Section} */
const BACKGROUND_TAB = {
  id: SECTION.appearanceBackground,
  label: 'Background', tab: 'Background', parent: SECTION.appearance, icon: ICONS.appearance,
  html: () => backgroundGroups().map(g => group(g.heading, g.options.map(asRow).join(''))).join(''),
  sync: syncSeeThrough,
  click: e => pictureClick(targetOf(e), body, redraw),
};

export default BACKGROUND_TAB;
