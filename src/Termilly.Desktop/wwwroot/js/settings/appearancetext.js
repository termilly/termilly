// @ts-check
// Settings › Appearance › Text: the terminals', the agents' and the app's fonts, text size, how terminal text is drawn, the cursor.

import { HOST } from '../protocol.js';
import { onHost, sys, SYSTEM_NAME } from '../host.js';
import { state, getSetting, GROUPS } from '../store.js';
import { TERM_FONT_VAR } from '../themes.js';
import { cssString, escapeHtml, ICONS, keysHtml } from '../ui.js';
import { setSetting, updateSettings, MIN_FONT_SIZE, MAX_FONT_SIZE, MIN_ZOOM, MAX_ZOOM, ZOOM_STEP, DEFAULT_ZOOM } from '../preferences.js';
import { row, seg, toggle, group, setRange } from './controls.js';
import { SECTION, body, layer } from './page.js';
import { SETTING_VALUES } from '../constants.js';
import { agentFontSize, setAgentFontSize, followTerminalFont } from '../agentfont.js';
import { field, find, targetOf } from '../dom.js';

/** The choices of the settings used here (C#'s SettingValues). */
const { textSmoothing, cursorStyle } = SETTING_VALUES;

/** The font settings the one font list picks for: the terminals', the agents' (the Termilly view's) and the app's. */
const TERMINAL_FONT = 'terminal.fontFamily';
const AGENT_FONT = 'agents.font';
const APP_FONT = 'interface.font';
/** Which of them the list is setting now. */
let fontTarget = TERMINAL_FONT;
/** The fonts the host found: the monospace ones (for terminals) and all of them (for agents and the app). */
/** @type {string[]} */
let installedFonts = [];
/** @type {string[]} */
let uiFonts = [];

const FONT_PICKER = '.font-picker';
const FONT_LIST = '.font-list';
/** The class of the line a font list shows when nothing matches. */
const NO_FONTS_CLASS = 'none';

/**
 * Searchable font list bound to a setting (see FONT_TARGETS).
 * @param {string} key
 */
const fontPicker = key => `
  <div class="font-picker" data-font-setting="${key}">
    <input class="field font-search" type="text" placeholder="Search fonts" spellcheck="false" autocomplete="off" aria-label="Search fonts">
    <div class="font-list" role="listbox"></div>
  </div>`;

/** A step of the size buttons for text, in pixels. */
const FONT_STEP = 1;
const TEXT_SIZE_KEYS = `${keysHtml('Ctrl +')} ${keysHtml('Ctrl -')} ${keysHtml('Ctrl 0')}`;

/**
 * The size the slider sets.
 * @typedef {{ value: number, min: number, max: number, step: number, text: string, keys: string }} Size
 */

/**
 * A text size, in pixels.
 * @param {number} px
 * @param {string} keys
 * @returns {Size}
 */
const textSize = (px, keys) => ({ value: px, min: MIN_FONT_SIZE, max: MAX_FONT_SIZE, step: FONT_STEP, text: `${px}px`, keys });

/** The whole app's size, its text, icons and terminals together (zoom, in percent). */
function appSize() {
  const zoom = state.settings.interface.zoom ?? DEFAULT_ZOOM;
  return { value: zoom, min: MIN_ZOOM, max: MAX_ZOOM, step: ZOOM_STEP, text: `${zoom}%`,
    keys: `${keysHtml('Ctrl Shift +')} ${keysHtml('Ctrl Shift -')} ${keysHtml('Ctrl Shift 0')}` };
}

/**
 * What the switch picks between: the fonts the list shows and the size beside it. The agents' font can go back to the
 * terminals', and the app's to the system's default ('' → null; unset, its name in the note and its look in the list).
 * @typedef {object} FontTarget
 * @property {string} label
 * @property {string} icon
 * @property {() => string[]} fonts
 * @property {string} fallback
 * @property {{ label: string, note: string, css: string }} [unset]
 * @property {string} [hint] after the note, while it's picked
 * @property {() => Size} size
 * @property {(value: number) => void} setSize
 */
/** @type {Record<string, FontTarget>} */
const FONT_TARGETS = {
  [TERMINAL_FONT]: {
    label: 'Terminal', icon: ICONS.terminal, fonts: () => installedFonts, fallback: 'monospace',
    size: () => textSize(state.settings.terminal.fontSize, TEXT_SIZE_KEYS),
    setSize: value => updateSettings(GROUPS.terminal, { fontSize: value }),
  },
  [AGENT_FONT]: {
    label: 'Agents', icon: ICONS.viewDetailed, fonts: () => uiFonts, fallback: 'monospace',
    unset: { label: 'Same as terminal', note: 'Same as terminal', css: `var(${TERM_FONT_VAR})` },
    hint: 'For Minimal, Compact and Detailed. Full uses the terminal font.',
    size: () => textSize(agentFontSize(), ''),
    setSize: setAgentFontSize,
  },
  [APP_FONT]: {
    label: 'App', icon: ICONS.appearance, fonts: () => uiFonts, fallback: 'sans-serif',
    unset: sys.name === SYSTEM_NAME.linux
      ? { label: 'System default', note: 'System default', css: 'var(--ui-default-font)' }
      : { label: 'Windows default (Corbel)', note: 'Windows default', css: 'var(--ui-default-font)' },
    size: appSize,
    setSize: value => updateSettings(GROUPS.interface, { zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) }),
  },
};

/** The note over the switch: every font by name, the picked one first, then what the picked one is for. */
function fontNote() {
  const keys = [fontTarget, ...Object.keys(FONT_TARGETS).filter(key => key !== fontTarget)];
  const names = keys.map(key => {
    const name = escapeHtml(getSetting(key) ?? FONT_TARGETS[key].unset?.note ?? '');
    return `${FONT_TARGETS[key].label}: ${key === fontTarget ? `<b>${name}</b>` : name}`;
  });
  const { hint } = FONT_TARGETS[fontTarget];
  return names.join(' · ') + (hint ? `<br>${hint}` : '');
}

/**
 * Fills each font list on the page with the fonts its search matches, each shown in itself.
 * @param {HTMLElement} root
 */
function renderFontLists(root) {
  for (const picker of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(FONT_PICKER))) {
    const key = /** @type {string} */ (picker.dataset.fontSetting);
    const { fonts: available, fallback, unset } = FONT_TARGETS[key];
    const query = field(picker, '.font-search').value.trim().toLowerCase();
    const chosen = getSetting(key);
    const fonts = !chosen || available().includes(chosen) ? available() : [chosen, ...available()];
    const options = fonts.filter(f => f.toLowerCase().includes(query))
      .map(font => /** @type {[string, string]} */ ([font, font]));
    if (unset?.label.toLowerCase().includes(query)) options.unshift(['', unset.label]);
    find(picker, FONT_LIST).replaceChildren(...options.map(([font, label]) => {
      const option = document.createElement('button');
      option.className = 'font-option';
      option.dataset.font = font;
      option.style.fontFamily = font ? `"${cssString(font)}", ${fallback}` : unset?.css ?? '';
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
  syncFonts(body); // the size beside it is the one of what it picks now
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
  const range = /** @type {HTMLInputElement | null} */ (root.querySelector('#font-size-range'));
  if (range) {
    const size = FONT_TARGETS[fontTarget].size();
    Object.assign(range, { min: String(size.min), max: String(size.max), step: String(size.step) });
    setRange(range, size.value);
    find(root, '#font-size-value').textContent = size.text;
    find(root, '#font-size-keys').innerHTML = size.keys;
  }
  for (const picker of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(FONT_PICKER))) {
    const chosen = getSetting(/** @type {string} */ (picker.dataset.fontSetting)) ?? '';
    for (const option of /** @type {NodeListOf<HTMLElement>} */ (picker.querySelectorAll('.font-option'))) option.classList.toggle('selected', option.dataset.font === chosen);
  }
  for (const b of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-font-target]'))) {
    const on = b.dataset.fontTarget === fontTarget;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
  const note = root.querySelector('#font-target-note');
  if (note) note.innerHTML = fontNote();
}

/** @type {import('./page.js').Section} */
const TEXT = {
  id: SECTION.appearanceText,
  label: 'Text', tab: 'Text', parent: SECTION.appearance, icon: ICONS.appearance,
  // One list for every font; the switch picks which one it sets, and the note shows all the choices.
  // The note's line has the size's keys at its right; under it the switch, with the size of what it picks.
  html: () => group('Font', row('', '<span class="font-note-line"><span id="font-target-note"></span><span class="font-keys" id="font-size-keys"></span></span>', `
        <div class="font-head">
          <span class="seg font-target" role="tablist" aria-label="Font for">
            ${Object.entries(FONT_TARGETS).map(([key, { label, icon }]) => `<button data-font-target="${key}" role="tab">${icon}${label}</button>`).join('')}
          </span>
          <div class="size-control">
            <button id="font-smaller" title="Smaller"><svg viewBox="0 0 12 12"><path d="M2.5 6h7"/></svg></button>
            <input id="font-size-range" type="range" aria-label="Size">
            <button id="font-larger" title="Larger"><svg viewBox="0 0 12 12"><path d="M6 2.5v7M2.5 6h7"/></svg></button>
            <span id="font-size-value"></span>
          </div>
        </div>
        ${fontPicker(fontTarget)}`, { stack: true, keywords: 'font family typeface terminal agent agents minimal compact detailed app size zoom bigger smaller' }))
    + group('Terminal text',
      row('GPU rendering', 'Drawn by the graphics card: smoother and faster. Greyscale text.',
        toggle('terminal.gpuRendering'), { keywords: 'gpu webgl renderer performance frame rate fps smooth scroll', needs: '!terminal.lowMemory' })
      + row('Low memory', 'Less memory, more CPU. Turns GPU rendering off. After a restart.',
        toggle('terminal.lowMemory'), { keywords: 'memory ram vram gpu graphics card low light lean performance' })
      // ClearType is Windows' own; on Linux the desktop's font settings decide.
      + (sys.name === SYSTEM_NAME.linux ? '' : row('Text smoothing', 'Without GPU rendering only.',
        seg('terminal.textSmoothing', [[textSmoothing.grayscale, 'Greyscale'], [textSmoothing.clearType, 'ClearType']])))
      + row('Line height', '', seg('terminal.lineHeight', [['1', '1.0'], ['1.2', '1.2'], ['1.4', '1.4'], ['1.6', '1.6']])))
    + group('Cursor',
      row('Style', '', seg('terminal.cursorStyle', [[cursorStyle.bar, 'Bar'], [cursorStyle.block, 'Block'], [cursorStyle.underline, 'Underline']]))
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
    const target = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-font-target]'));
    if (target) {
      showFontTarget(/** @type {string} */ (target.dataset.fontTarget));
      return true;
    }
    const by = targetOf(e).closest('#font-larger') ? 1 : targetOf(e).closest('#font-smaller') ? -1 : 0;
    const { size, setSize } = FONT_TARGETS[fontTarget];
    if (by) setSize(size().value + by * size().step);
    return !!by;
  },
  input(e) {
    if (targetOf(e).classList.contains('font-search')) renderFontLists(body);
    if (targetOf(e).id === 'font-size-range') FONT_TARGETS[fontTarget].setSize(Number(/** @type {HTMLInputElement} */ (e.target).value));
  },
};

export default TEXT;

onHost(HOST.fonts, m => {
  installedFonts = m.fonts;
  uiFonts = m.uiFonts ?? [];
  // Also in search results, where a font list shows though the open section is another one.
  if (!layer.hidden && body.querySelector(FONT_PICKER)) renderFontLists(body);
});
