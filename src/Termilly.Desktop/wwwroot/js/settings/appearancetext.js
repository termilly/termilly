// @ts-check
// Settings › Appearance › Text: the terminals', the agents' and the app's fonts, text size, how terminal text is drawn, the cursor.

import { HOST } from '../protocol.js';
import { onHost, sys, SYSTEM_NAME } from '../host.js';
import { state, getSetting, GROUPS } from '../store.js';
import { TERM_FONT_VAR, currentTheme, THEME_BASE } from '../themes.js';
import { cssString, ICONS } from '../ui.js';
import { setSetting, updateSettings } from '../preferences.js';
import { zoomStepsHtml, zoomOf, MINUS_ICON, PLUS_ICON } from '../zoomrules.js';
import { syncZoomSteps } from '../zoomsteps.js';
import { textVariables } from '../textbrightness.js';
import { textWeight } from '../textweight.js';
import { brightnessSlider, weightSlider } from '../textsliders.js';
import { terminalSampleColours } from '../terminals.js';
import { row, seg, toggle, group } from './controls.js';
import { cursorChoice, lineHeightChoice } from './appearancepictures.js';
import { SECTION, body, layer } from './page.js';
import { SETTING_VALUES } from '../constants.js';
import { agentFontSize, setAgentFontSize, followTerminalFont } from '../agentfont.js';
import { field, find, targetOf } from '../dom.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { textSmoothing } = SETTING_VALUES;

/** The font settings the one font list picks for: the terminals', the agents' (the Chat view's) and the app's. */
const TERMINAL_FONT = 'terminal.fontFamily';
const AGENT_FONT = 'agents.font';
const APP_FONT = 'interface.font';
/** Which of them the list is setting now. */
let fontTarget = TERMINAL_FONT;
/** Whether the font list is open (after Change) or only the picked font's sample shows; each new draw shuts it. */
let fontListOpen = false;
/** The fonts the host found: the monospace ones (for terminals) and all of them (for agents and the app). */
/** @type {string[]} */
let installedFonts = [];
/** @type {string[]} */
let uiFonts = [];

const FONT_PICKER = '.font-picker';
const FONT_LIST = '.font-list';
const FONT_SEARCH = '.font-search';
/** The button under the switch: it opens the font list, and shuts it again. */
const LIST_BUTTON = Object.freeze({ open: 'Change', shut: 'Done' });
/** The class of the line a font list shows when nothing matches. */
const NO_FONTS_CLASS = 'none';

/**
 * Searchable font list bound to a setting (see FONT_TARGETS).
 * @param {string} key
 */
const fontPicker = key => `
  <div class="font-picker" data-font-setting="${key}" hidden>
    <input class="field font-search" type="text" placeholder="Search fonts" spellcheck="false" autocomplete="off" aria-label="Search fonts">
    <div class="font-list" role="listbox"></div>
  </div>`;

/** A step of the size buttons for text, in pixels. */
const FONT_STEP = 1;
/** The size buttons' tooltips with the keys that do the same, for the terminals' text. */
const TEXT_SIZE_TITLES = { smaller: 'Smaller (Ctrl -)', larger: 'Larger (Ctrl +)' };
/** The agents' size has no keys of its own on this page: there Ctrl + and - are the terminals'. */
const PLAIN_SIZE_TITLES = { smaller: 'Smaller', larger: 'Larger' };

/**
 * The size - and + set.
 * @typedef {{ value: number, step: number, text: string, titles: { smaller: string, larger: string } }} Size
 */

/**
 * A text size, in pixels.
 * @param {number} px
 * @param {Size['titles']} titles
 * @returns {Size}
 */
const textSize = (px, titles) => ({ value: px, step: FONT_STEP, text: `${px}px`, titles });

/**
 * What the switch picks between: the fonts the list shows, and the size, weight and brightness in the card. The agents' font can go back to the
 * terminals', and the app's to the system's default ('' → null; unset, its name in the note and its look in the list).
 * @typedef {object} FontTarget
 * @property {string} label
 * @property {string} icon
 * @property {() => string[]} fonts
 * @property {string} fallback
 * @property {{ label: string, note: string, css: string }} [unset]
 * @property {string} [desc] beside the font's name, while it's picked
 * @property {string} sample a few words as they look where the font is used (HTML)
 * @property {() => Size} [size] none for the app's: Zoom is its size
 * @property {(value: number) => void} [setSize]
 * @property {string} weight the setting of its text's weight
 * @property {string} brightness the setting of its text's brightness
 * @property {(level: number) => [string, string][]} [colours] the sample's text colours at a level; else the app's
 */
/** @type {Record<string, FontTarget>} */
const FONT_TARGETS = {
  [TERMINAL_FONT]: {
    label: 'Terminal', icon: ICONS.terminal, fonts: () => installedFonts, fallback: 'monospace',
    sample: '<span class="font-sample-dim">~/project</span> $ git status<br>On branch main',
    size: () => textSize(state.settings.terminal.fontSize, TEXT_SIZE_TITLES),
    setSize: value => updateSettings(GROUPS.terminal, { fontSize: value }),
    weight: 'terminal.textWeight',
    brightness: 'terminal.textBrightness',
    colours: terminalSampleColours,
  },
  [AGENT_FONT]: {
    label: 'Agents', icon: ICONS.agentFont, fonts: () => uiFonts, fallback: 'monospace',
    unset: { label: 'Same as terminal', note: 'Same as terminal', css: `var(${TERM_FONT_VAR})` },
    desc: 'Every view but Native',
    sample: 'I read the failing test and fixed the date check.<br><span class="font-sample-dim">Edited</span> src/schedule.js <span class="font-sample-add">+4</span> <span class="font-sample-del">-2</span>',
    size: () => textSize(agentFontSize(), PLAIN_SIZE_TITLES),
    setSize: setAgentFontSize,
    weight: 'agents.textWeight',
    brightness: 'agents.textBrightness',
  },
  [APP_FONT]: {
    label: 'App', icon: ICONS.appearance, fonts: () => uiFonts, fallback: 'sans-serif',
    unset: sys.name === SYSTEM_NAME.linux
      ? { label: 'System default', note: 'System default', css: 'var(--ui-default-font)' }
      : { label: 'Windows default (Corbel)', note: 'Windows default', css: 'var(--ui-default-font)' },
    sample: 'Workspaces · Settings · Notifications',
    weight: 'interface.textWeight',
    brightness: 'interface.textBrightness',
  },
};

/**
 * How a font is drawn: by its name with the target's fallback, or, for '' (unset), as what it follows.
 * @param {FontTarget} target
 * @param {string} font
 */
const fontCss = (target, font) => (font ? `"${cssString(font)}", ${target.fallback}` : target.unset?.css ?? '');

/**
 * Fills each font list on the page with the fonts its search matches, each shown in itself.
 * @param {HTMLElement} root
 */
function renderFontLists(root) {
  for (const picker of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(FONT_PICKER))) {
    const key = /** @type {string} */ (picker.dataset.fontSetting);
    const { fonts: available, unset } = FONT_TARGETS[key];
    const query = field(picker, FONT_SEARCH).value.trim().toLowerCase();
    const chosen = getSetting(key);
    const fonts = !chosen || available().includes(chosen) ? available() : [chosen, ...available()];
    const options = fonts.filter(f => f.toLowerCase().includes(query))
      .map(font => /** @type {[string, string]} */ ([font, font]));
    if (unset?.label.toLowerCase().includes(query)) options.unshift(['', unset.label]);
    find(picker, FONT_LIST).replaceChildren(...options.map(([font, label]) => {
      const option = document.createElement('button');
      option.className = 'font-option';
      option.dataset.font = font;
      option.style.fontFamily = fontCss(FONT_TARGETS[key], font);
      option.textContent = label;
      option.insertAdjacentHTML('beforeend', '<svg class="check" viewBox="0 0 12 12"><path d="M2.5 6.5l2.5 2.5 4.5-5.5"/></svg>');
      return option;
    }));
    if (!options.length) {
      const none = document.createElement('div');
      none.className = NO_FONTS_CLASS;
      none.textContent = available().length ? 'No matching fonts' : 'Loading fonts…';
      find(picker, FONT_LIST).append(none);
    }
  }
  syncFonts(root);
}

/**
 * Points the font list at one of the fonts (FONT_TARGETS), keeping the search text.
 * @param {string} key
 */
function showFontTarget(key) {
  fontTarget = key;
  syncFonts(body); // the card's size, weight and brightness are now the ones of what it picks
  const picker = /** @type {HTMLElement | null} */ (body.querySelector(FONT_PICKER));
  if (!picker) return;
  picker.dataset.fontSetting = key;
  renderFontLists(body);
  revealChosenFonts();
}

/** Scrolls each font list (not the page) so its chosen font is in view. */
function revealChosenFonts() {
  for (const list of body.querySelectorAll(FONT_LIST)) {
    const option = list.querySelector('.font-option.selected');
    if (option) list.scrollTop += option.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
  }
}

/**
 * The text size, the chosen fonts, which font the list sets, and the note naming them all.
 * @param {HTMLElement} root
 */
function syncFonts(root) {
  syncZoomSteps(root);
  if (root.querySelector('#font-card')) showPickedFont(root);
  for (const picker of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(FONT_PICKER))) {
    const chosen = getSetting(/** @type {string} */ (picker.dataset.fontSetting)) ?? '';
    for (const option of /** @type {NodeListOf<HTMLElement>} */ (picker.querySelectorAll('.font-option'))) option.classList.toggle('selected', option.dataset.font === chosen);
  }
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-font-target]'))) {
    const on = b.dataset.fontTarget === fontTarget;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
}

/**
 * The card under the switch: the picked font by name and a sample in it, Change or Done, its size, weight and brightness.
 * @param {HTMLElement} root
 */
function showPickedFont(root) {
  const target = FONT_TARGETS[fontTarget];
  const size = target.size?.();
  find(root, '#font-size-row').hidden = !size;
  if (size) {
    find(root, '#font-size-value').textContent = size.text;
    find(root, '#font-smaller').title = size.titles.smaller;
    find(root, '#font-larger').title = size.titles.larger;
  }
  const brightness = getSetting(target.brightness) ?? 0;
  // The switch picks whose weight and brightness the sliders set.
  weightSlider.point(root, target.weight);
  brightnessSlider.point(root, target.brightness);
  const font = getSetting(fontTarget) ?? '';
  const name = find(root, '#font-card-name');
  name.textContent = font || target.unset?.note || '';
  name.style.fontFamily = fontCss(target, font);
  find(root, '#font-card-desc').textContent = target.desc ?? '';
  const sample = find(root, '#font-sample');
  sample.innerHTML = target.sample;
  sample.style.fontFamily = fontCss(target, font);
  sample.style.fontSize = size ? `${size.value}px` : '';
  sample.style.fontWeight = String(textWeight(getSetting(target.weight) ?? 0));
  const colours = target.colours ?? (level => textVariables(level, currentTheme().base === THEME_BASE.light));
  for (const [name, value] of colours(brightness)) sample.style.setProperty(name, value);
  find(root, '#font-change').textContent = fontListOpen ? LIST_BUTTON.shut : LIST_BUTTON.open;
}

/**
 * A line in the font card: its name, then - its value + (ids for the line, the buttons and the value).
 * @param {{ id: string, label: string, less: string, value: string, more: string, titles: Size['titles'] }} line
 */
const cardSteps = ({ id, label, less, value, more, titles }) => `
          <div class="font-card-row" id="${id}">
            <span class="font-card-label">${label}</span>
            <div class="size-control font-size-steps">
              <button id="${less}" title="${titles.smaller}">${MINUS_ICON}</button>
              <span class="font-step-value" id="${value}"></span>
              <button id="${more}" title="${titles.larger}">${PLUS_ICON}</button>
            </div>
          </div>`;

/** Opens or shuts the font list under the picked font. */
function toggleFontList() {
  fontListOpen = !fontListOpen;
  const picker = /** @type {HTMLElement | null} */ (body.querySelector(FONT_PICKER));
  if (!picker) return;
  picker.hidden = !fontListOpen;
  syncFonts(body);
  if (fontListOpen) {
    revealChosenFonts();
    field(picker, FONT_SEARCH).focus();
  }
}

/** @type {import('./page.js').Section} */
const TEXT = {
  id: SECTION.appearanceText,
  label: 'Text', tab: 'Text', parent: SECTION.appearance, icon: ICONS.appearance,
  // The switch picks which font the card shows, with its size, weight and brightness; one font list, shut until Change, sets it.
  html: () => (fontListOpen = false, group('Font', row('', '', `
        <div class="font-head">
          <span class="seg font-target" role="tablist" aria-label="Font for">
            ${Object.entries(FONT_TARGETS).map(([key, { label, icon }]) => `<button data-font-target="${key}" role="tab">${icon}${label}</button>`).join('')}
          </span>
        </div>
        <div class="font-card" id="font-card">
          <div class="font-card-head">
            <span class="font-card-name" id="font-card-name"></span><span class="font-card-desc" id="font-card-desc"></span>
            <button class="btn" id="font-change">${LIST_BUTTON.open}</button>
          </div>
          <div class="font-sample" id="font-sample"></div>
          ${cardSteps({ id: 'font-size-row', label: 'Size', less: 'font-smaller', value: 'font-size-value', more: 'font-larger', titles: PLAIN_SIZE_TITLES })}
          <div class="font-card-row" id="font-weight-row">
            <span class="font-card-label">Weight</span>
            ${weightSlider.html(FONT_TARGETS[fontTarget].weight, 'Weight')}
          </div>
          <div class="font-card-row" id="font-brightness-row">
            <span class="font-card-label">Brightness</span>
            ${brightnessSlider.html(FONT_TARGETS[fontTarget].brightness, 'Brightness')}
          </div>
          ${fontPicker(fontTarget)}
        </div>`, { stack: true, keywords: 'font family typeface terminal agent agents minimal compact detailed app size bigger smaller weight bold bolder thin lighter brightness brighter dimmer softer stronger contrast intensity' })
      + row('Zoom', 'The whole app: text, icons and terminals.',
        `<div class="size-control font-size-steps zoom-steps">${zoomStepsHtml(zoomOf(state.settings))}</div>`, { keywords: 'zoom app size scale bigger smaller percent' })))
    + group('Terminal text',
      row('GPU rendering', 'Drawn by the graphics card: smoother and faster. Greyscale text.',
        toggle('terminal.gpuRendering'), { keywords: 'gpu webgl renderer performance frame rate fps smooth scroll', needs: '!terminal.lowMemory' })
      + row('Low memory', 'Less memory, more CPU. Turns GPU rendering off. After a restart.',
        toggle('terminal.lowMemory'), { keywords: 'memory ram vram gpu graphics card low light lean performance' })
      // ClearType is Windows' own; on Linux the desktop's font settings decide.
      + (sys.name === SYSTEM_NAME.linux ? '' : row('Text smoothing', 'Without GPU rendering only.',
        seg('terminal.textSmoothing', [[textSmoothing.grayscale, 'Greyscale'], [textSmoothing.clearType, 'ClearType']]), { needs: '!terminal.gpuRendering|terminal.lowMemory' }))
      + row('Line height', '', lineHeightChoice(), { stack: true }))
    + group('Cursor',
      row('Style', '', cursorChoice(), { stack: true })
      + row('Blink', '', toggle('terminal.cursorBlink'))),
  opened: revealChosenFonts,
  drawn: renderFontLists,
  sync: syncFonts,
  click(e) {
    const font = /** @type {HTMLElement | null} */ (targetOf(e).closest('.font-option'));
    if (font) {
      const key = /** @type {string} */ (/** @type {HTMLElement} */ (font.closest(FONT_PICKER)).dataset.fontSetting);
      if (key === AGENT_FONT && !font.dataset.font) followTerminalFont(); // its size too
      else setSetting(key, font.dataset.font || null);
      return true;
    }
    if (targetOf(e).closest('#font-change')) {
      toggleFontList();
      return true;
    }
    const target = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-font-target]'));
    if (target) {
      showFontTarget(/** @type {string} */ (target.dataset.fontTarget));
      return true;
    }
    const { size, setSize } = FONT_TARGETS[fontTarget];
    const by = targetOf(e).closest('#font-larger') ? 1 : targetOf(e).closest('#font-smaller') ? -1 : 0;
    if (!by || !size || !setSize) return false;
    setSize(size().value + by * size().step);
    return true;
  },
  input(e) {
    if (weightSlider.input(targetOf(e), setSetting) || brightnessSlider.input(targetOf(e), setSetting)) return;
    if (targetOf(e).classList.contains('font-search')) renderFontLists(body);
  },
};

export default TEXT;

onHost(HOST.fonts, m => {
  installedFonts = m.fonts;
  uiFonts = m.uiFonts ?? [];
  // Also in search results, where a font list shows though the open section is another one.
  if (!layer.hidden && body.querySelector(FONT_PICKER)) renderFontLists(body);
});
