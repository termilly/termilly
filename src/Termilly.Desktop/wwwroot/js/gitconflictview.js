// @ts-check
// A conflicted file in the Git window (#113, research/mockups/merge-conflicts g1-g3): the side checked out and the
// side coming in, side by side, with the result under them. A conflict is settled by keeping a side's lines (or
// single lines, by their numbers), both, or typing in the result; what's settled is written as it goes, and the file
// is staged once every conflict in it is. The merge bar (js/gitmerge.js) takes a side for the conflict in view.

import { PAGE } from './protocol.js';
import { state, on, EVENTS } from './store.js';
import { toggleWrap } from './preview.js';
import { escapeHtml, ICONS } from './ui.js';
import { targetOf } from './dom.js';
import { ITEM } from './gitsearch.js';
import { gw, ask, askOn, repoNow } from './gitwindowstate.js';
import { diffPathHtml } from './gitfolders.js';
import { els, isOpen, useRight, showGitError, SIDE, CONFLICT_LABEL } from './gitwindowparts.js';
import {
  SIDE_TAKE, newChoices, conflictsOf, isSettled, allSettled, take, keepSide, toggleLine, chosenLines, fileText, sideNames,
} from './gitconflict.js';

/** @typedef {import('./gitconflict.js').ConflictFile} ConflictFile */
/** @typedef {import('./gitconflict.js').ConflictChoice} ConflictChoice */
/** @typedef {import('./gitconflict.js').ConflictPart} ConflictPart */
/** @typedef {{ conflict: number, agent: string, why: string, lines: string[] }} Suggestion */

const { rightEl } = els;
/** The resolver's panes, there while it's shown. */
const GRID = '.mc-grid';
/** How long typing pauses before what's settled is written. */
const SAVE_AFTER_MS = 600;
/** Space above an agent's suggestion card when it scrolls into view, as its margin in gitmerge.css. */
const CARD_GAP_PX = 6;
const CHEVRON_UP = '<svg viewBox="0 0 16 16"><path d="M3.5 10L8 5.5 12.5 10"/></svg>';
/** The panes, as their data-mc-pane says. */
const PANE = Object.freeze({ ours: 'ours', theirs: 'theirs', result: 'result' });
/** What a click in the view asks for, as its data-mc says. */
const ACT = Object.freeze({ keep: 'keep', pick: 'pick', prev: 'prev', next: 'next', use: 'use', edit: 'edit', skip: 'skip' });

/**
 * The conflicted file in view: its parts, what each conflict is settled to, the one in view, and the version on disk
 * that the next write must still match.
 */
export const conflictView = {
  /** @type {ConflictFile | null} */ file: null,
  /** @type {ConflictChoice[]} */ choices: [],
  at: 0,
  staged: false,
  teamRun: false,
  /** @type {Suggestion | null} */ suggestion: null,
  /** The repository the file is in, and the server it's on (null: this PC): a write goes there, wherever the window is now. */
  root: '',
  /** @type {string | null} */ server: null,
  /** @type {ReturnType<typeof setTimeout> | null} */ timer: null,
  /** @type {Promise<boolean> | null} */ saving: null,
  /** The file being opened, so a refresh meanwhile doesn't open it twice. @type {string | null} */ loading: null,
  /** Called after a write (the merge bar and list follow it): whether the file shown is staged now, or null for another file. */
  /** @type {(staged: boolean | null) => void} */ written: () => {},
  /** Called to open another conflicted file (Alt+Down past this file's last conflict). */
  /** @type {(step: number) => void} */ beyond: () => {},
};

/** Whether the resolver shows this file now. */
export const showsConflict = (/** @type {string} */ path) => !rightEl.hidden && conflictView.file?.path === path && !!rightEl.querySelector(GRID);

/**
 * Shows a conflicted file in the resolver; one shown already stays as it is (a refresh doesn't undo what's picked).
 * @param {{ path: string }} item
 * @param {{ teamRun: boolean, last?: boolean }} options which names the sides get; last: open at its last conflict
 */
export async function showConflict(item, { teamRun, last = false }) {
  useRight(false);
  gw.diffState = null;
  gw.selection = { kind: ITEM.file, side: SIDE.unstaged, path: item.path };
  if (showsConflict(item.path) || conflictView.loading === item.path) return;
  conflictView.loading = item.path;
  rightEl.innerHTML = '<div class="gw-message">Loading</div>';
  /** @type {ConflictFile} */
  let file;
  try {
    await saveNow(); // what was settled in the file shown before is written first, to its own repository
    file = await ask(PAGE.gitviewConflict, { root: repoNow().root, path: item.path });
  } catch (e) {
    rightEl.innerHTML = `<div class="gw-message">${escapeHtml(/** @type {Error} */ (e).message)} Once it's settled, Mark as resolved from its menu.</div>`;
    return;
  } finally {
    conflictView.loading = null;
  }
  Object.assign(conflictView, { file, choices: newChoices(file), staged: false, teamRun, suggestion: null, root: repoNow().root, server: gw.server });
  conflictView.at = last ? Math.max(0, conflictView.choices.length - 1) : 0;
  draw();
  scrollToConflict();
}

/** The conflict in view, and its part of the file. */
export function current() {
  const file = /** @type {ConflictFile} */ (conflictView.file);
  const { part } = conflictsOf(file)[conflictView.at];
  return { part, choice: conflictView.choices[conflictView.at] };
}

/**
 * The merge bar's Take: a side, or both, for the conflict in view.
 * @param {string} side one of SIDE_TAKE
 */
export function takeForCurrent(side) {
  if (!conflictView.file) return;
  const { part, choice } = current();
  take(choice, part, side);
  changed();
}

/** Drawn again, and written soon. */
function changed() {
  conflictView.suggestion = null;
  draw();
  saveSoon();
}

// ---- Drawing ----

function draw() {
  const file = /** @type {ConflictFile} */ (conflictView.file);
  const names = sideNames(conflictView.teamRun);
  const scrolls = [...rightEl.querySelectorAll('.mc-pane .pv-scroll')].map(s => [s.scrollTop, s.scrollLeft]);
  const wrap = state.settings.changes.wrap ? ' wrap' : '';
  rightEl.innerHTML = `${headHtml(file)}<div class="mc-grid">`
    + paneHtml(PANE.ours, names.ours, file.oursLabel, sideRowsHtml(file, SIDE_TAKE.ours), wrap)
    + paneHtml(PANE.theirs, names.theirs, file.theirsLabel, sideRowsHtml(file, SIDE_TAKE.theirs), wrap)
    + paneHtml(PANE.result, 'Result', file.path, resultRowsHtml(file, names), wrap)
    + '</div>';
  rightEl.querySelectorAll('.mc-pane .pv-scroll').forEach((s, i) => {
    if (scrolls[i]) [s.scrollTop, s.scrollLeft] = scrolls[i];
  });
  rightEl.querySelectorAll('textarea.mc-edit').forEach(t => fit(/** @type {HTMLTextAreaElement} */ (t)));
}

/** @param {ConflictFile} file */
function headHtml(file) {
  const count = conflictView.choices.length;
  const left = conflictView.choices.filter(c => !isSettled(c)).length;
  return `<div class="gw-diff-head"><span class="gw-side-label mc-label">${CONFLICT_LABEL}</span>`
    + diffPathHtml(file.path)
    + `<span class="mc-pos">${conflictView.at + 1} of ${count}${left ? ` · ${left} left` : ' · all settled'}</span>`
    + `<button class="pane-btn" data-mc="${ACT.prev}" title="Previous conflict (Alt+Up)">${CHEVRON_UP}</button>`
    + `<button class="pane-btn" data-mc="${ACT.next}" title="Next conflict (Alt+Down)">${ICONS.chevronDown}</button>`
    + `<span class="seg pv-seg"><button class="${state.settings.changes.wrap ? 'on' : ''}" data-gw-wrap aria-pressed="${!!state.settings.changes.wrap}" title="Wrap long lines">Wrap</button></span></div>`;
}

/**
 * @param {string} pane @param {string} tag @param {string} where @param {string} rows @param {string} wrap
 */
const paneHtml = (pane, tag, where, rows, wrap) => `<div class="mc-pane mc-${pane}" data-mc-pane="${pane}">`
  + `<div class="mc-pane-h"><span class="mc-tag">${escapeHtml(tag)}</span><span class="mc-where" title="${escapeHtml(where)}">${escapeHtml(where)}</span></div>`
  + `<div class="pv-scroll gw-diff${wrap}"><div class="pv-rows">${rows}</div></div></div>`;

/** @param {number | string} no @param {string} text @param {string} [cls] @param {string} [data] */
const rowHtml = (no, text, cls = 'ctx', data = '') => `<div class="pv-row ${cls}"${data}><span class="pv-no">${no}</span>`
  + `<span class="pv-code">${escapeHtml(text)}</span></div>`;

/**
 * One side as it would be on its own: the lines both agree on, and its side of each conflict with Keep these lines
 * above it; its line numbers pick single lines.
 * @param {ConflictFile} file @param {'ours' | 'theirs'} side
 */
function sideRowsHtml(file, side) {
  let no = 0;
  let k = 0;
  return file.parts.map(part => {
    if (part.same) return part.same.map(line => rowHtml(++no, line)).join('');
    const choice = conflictView.choices[k];
    const lines = part[side] ?? [];
    const all = lines.length > 0 && choice.text === null && choice[side].size === lines.length;
    const bar = `<div class="gw-hunk-bar mc-block-bar${k === conflictView.at ? ' mc-at' : ''}" data-mc-c="${k}">`
      + `<span>Conflict ${k + 1}</span><button class="btn small${all ? ' primary' : ''}" data-mc="${ACT.keep}" data-mc-side="${side}" data-mc-c="${k}"`
      + `${lines.length ? '' : ' disabled'}>${all ? 'Kept' : 'Keep these lines'}</button></div>`;
    const rows = lines.map((line, i) => rowHtml(++no, line, `mc-c${choice.text === null && choice[side].has(i) ? ' picked' : ''}`,
      ` data-l data-mc-side="${side}" data-mc-c="${k}" data-mc-i="${i}"`)).join('');
    k++;
    return bar + (rows || rowHtml('', '(no lines)', 'ctx mc-none'));
  }).join('');
}

/**
 * The file as it will be written: the lines both agree on, and each conflict as settled so far, typed into as it
 * stands; one not settled yet is a hole that says how to fill it.
 * @param {ConflictFile} file @param {{ ours: string, theirs: string }} names
 */
function resultRowsHtml(file, names) {
  let no = 0;
  let k = 0;
  const hint = conflictView.teamRun ? 'keep the team\'s lines, yours or both above, or type here' : 'keep yours, the incoming lines or both above, or type here';
  return file.parts.map(part => {
    if (part.same) return part.same.map(line => rowHtml(++no, line)).join('');
    const choice = conflictView.choices[k];
    const settled = isSettled(choice);
    const text = settled ? chosenLines(part, choice).join('\n') : '';
    const card = conflictView.suggestion?.conflict === k ? suggestionHtml(conflictView.suggestion) : '';
    const html = `${card}<div class="pv-row mc-block ${settled ? 'mc-s' : 'mc-hole'}${k === conflictView.at ? ' mc-at' : ''}" data-mc-c="${k}">`
      + `<span class="pv-no">${settled ? no + 1 : ''}</span><textarea class="mc-edit" data-mc-edit="${k}" wrap="off" spellcheck="false"`
      + ` aria-label="Conflict ${k + 1} in ${escapeHtml(names.ours)} and ${escapeHtml(names.theirs)}" placeholder="Conflict ${k + 1}: ${hint}">${escapeHtml(text)}</textarea></div>`;
    no += settled ? chosenLines(part, choice).length : 0;
    k++;
    return html;
  }).join('');
}

/** @param {Suggestion} s */
const suggestionHtml = s => `<div class="mc-sug"><div class="mc-sug-h">${escapeHtml(s.agent)} suggests<span class="mc-sug-btns">`
  + `<button class="btn small primary" data-mc="${ACT.use}">Use this</button><button class="btn small" data-mc="${ACT.edit}">Edit</button>`
  + `<button class="btn small" data-mc="${ACT.skip}">Skip</button></span></div>`
  + `${s.why ? `<div class="mc-sug-why">${escapeHtml(s.why)}</div>` : ''}`
  + `<div class="pv-rows">${s.lines.map(line => rowHtml('', line, 'mc-s')).join('')}</div></div>`;

/** A result's typed text is as tall and wide as its lines, so the pane scrolls rather than the box. */
function fit(/** @type {HTMLTextAreaElement} */ box) {
  box.style.height = '0';
  box.style.height = `${box.scrollHeight}px`;
  box.style.width = '0';
  box.style.width = `${Math.max(box.scrollWidth, /** @type {HTMLElement} */ (box.parentElement).clientWidth - box.offsetLeft)}px`;
}

/** Centres the conflict in view; under an agent's suggestion the card's top comes first, so its header and buttons show. */
function scrollToConflict() {
  for (const at of rightEl.querySelectorAll('.mc-at')) {
    const card = at.previousElementSibling;
    if (card?.classList.contains('mc-sug')) showFromTop(/** @type {HTMLElement} */ (card));
    else at.scrollIntoView({ block: 'center' });
  }
}

/**
 * Scrolls only the card's own pane (scrollIntoView also moves the panes around it), and again once the layout has
 * settled, so the card's header is not left under the pane's top edge.
 * @param {HTMLElement} card
 */
function showFromTop(card) {
  const pane = /** @type {HTMLElement | null} */ (card.closest('.pv-scroll'));
  if (!pane) return;
  const place = () => {
    pane.scrollTop += card.getBoundingClientRect().top - pane.getBoundingClientRect().top - CARD_GAP_PX;
  };
  place();
  requestAnimationFrame(place);
}

/**
 * Shows an agent's suggestion over a conflict in the result.
 * @param {Suggestion} suggestion
 */
export function suggest(suggestion) {
  conflictView.suggestion = suggestion;
  conflictView.at = suggestion.conflict;
  draw();
  scrollToConflict();
}

// ---- Moving between conflicts ----

/**
 * The next or previous conflict; past this file's first or last, the next or previous conflicted file.
 * @param {number} step 1 or -1
 */
export function move(step) {
  if (!conflictView.file) return;
  const at = conflictView.at + step;
  if (at < 0 || at >= conflictView.choices.length) return void conflictView.beyond(step);
  conflictView.at = at;
  draw();
  scrollToConflict();
}

// ---- Writing ----

/** Written once typing and clicking pause. */
function saveSoon() {
  if (conflictView.timer) clearTimeout(conflictView.timer);
  conflictView.timer = setTimeout(() => void saveNow(), SAVE_AFTER_MS);
}

/**
 * Writes what's settled now (and waits for a write under way first); staged once every conflict is settled. False
 * when the write failed (the file changed meanwhile): then nothing may be committed.
 */
export async function saveNow() {
  if (conflictView.timer) clearTimeout(conflictView.timer);
  conflictView.timer = null;
  await conflictView.saving;
  const { file, choices, root, server } = conflictView;
  if (!file) return true;
  const stage = allSettled(choices);
  const text = fileText(file, choices);
  if (stage === conflictView.staged && text === lastWritten.get(file.version)) return true;
  conflictView.saving = write({ file, root, server, text, stage });
  const ok = await conflictView.saving;
  conflictView.saving = null;
  return ok;
}

/** By version: the text each write left, so a write that changes nothing isn't sent. */
/** @type {Map<string, string>} */
const lastWritten = new Map();

/**
 * @param {{ file: ConflictFile, root: string, server: string | null, text: string, stage: boolean }} what
 * @returns {Promise<boolean>}
 */
async function write({ file, root, server, text, stage }) {
  const shown = () => conflictView.file === file;
  try {
    const done = await askOn(server, PAGE.gitviewResolve, { root, path: file.path, text, version: file.version, stage });
    file.version = done.version;
    lastWritten.set(done.version, text);
    if (shown()) conflictView.staged = done.staged;
    conflictView.written(shown() ? done.staged : null);
    return true;
  } catch (e) {
    const why = `${file.path}: ${/** @type {Error} */ (e).message}`;
    if (shown()) rightEl.insertAdjacentHTML('afterbegin', `<div class="pv-note">${escapeHtml(why)}</div>`);
    else void showGitError(why);
    return false;
  }
}

// ---- Clicks and typing ----

/** @param {HTMLElement} at */
function clicked(at) {
  const k = Number(at.dataset.mcC ?? conflictView.at);
  const side = /** @type {'ours' | 'theirs'} */ (at.dataset.mcSide);
  const file = /** @type {ConflictFile} */ (conflictView.file);
  const { part } = conflictsOf(file)[k] ?? {};
  const choice = conflictView.choices[k];
  conflictView.at = Number.isNaN(k) ? conflictView.at : k;
  switch (at.dataset.mc) {
    case ACT.keep: keepSide(choice, part, side); return changed();
    case ACT.prev: return move(-1);
    case ACT.next: return move(1);
    case ACT.use:
    case ACT.edit: return useSuggestion(at.dataset.mc === ACT.edit);
    case ACT.skip:
      conflictView.suggestion = null;
      return draw();
    default: break;
  }
}

/** @param {boolean} thenType */
function useSuggestion(thenType) {
  const s = /** @type {Suggestion} */ (conflictView.suggestion);
  const choice = conflictView.choices[s.conflict];
  choice.text = s.lines.join('\n');
  changed();
  if (thenType) /** @type {HTMLTextAreaElement | null} */ (rightEl.querySelector(`[data-mc-edit="${s.conflict}"]`))?.focus();
}

rightEl.addEventListener('click', e => {
  if (!conflictView.file || !rightEl.querySelector(GRID)) return;
  if (targetOf(e).closest('[data-gw-wrap]')) return void toggleWrap();
  const number = /** @type {HTMLElement | null} */ (targetOf(e).closest('.pv-no'));
  const line = /** @type {HTMLElement | null} */ (number?.closest('[data-mc-i]') ?? null);
  if (line) {
    conflictView.at = Number(line.dataset.mcC);
    toggleLine(conflictView.choices[conflictView.at], /** @type {'ours' | 'theirs'} */ (line.dataset.mcSide), Number(line.dataset.mcI));
    return changed();
  }
  const act = /** @type {HTMLElement | null} */ (targetOf(e).closest('[data-mc]'));
  if (act) clicked(act);
});

rightEl.addEventListener('input', e => {
  const box = /** @type {HTMLTextAreaElement} */ (e.target);
  if (!box.matches?.('[data-mc-edit]') || !conflictView.file) return;
  const k = Number(box.dataset.mcEdit);
  const choice = conflictView.choices[k];
  conflictView.at = k;
  // Emptied, it's a hole again (not settled to nothing): a conflict is settled to no lines by keeping neither side.
  if (box.value === '') Object.assign(choice, { ours: new Set(), theirs: new Set(), text: null });
  else choice.text = box.value;
  fit(box);
  const row = /** @type {HTMLElement} */ (box.parentElement);
  row.classList.toggle('mc-s', isSettled(choice));
  row.classList.toggle('mc-hole', !isSettled(choice));
  saveSoon();
});

// Drawn again on a blur, so the panes above show what typing settled.
rightEl.addEventListener('focusout', e => {
  if (/** @type {HTMLElement} */ (e.target).matches?.('[data-mc-edit]') && conflictView.file && !rightEl.contains(/** @type {Node | null} */ (e.relatedTarget))) draw();
});

on(EVENTS.settings, () => {
  if (isOpen() && conflictView.file && rightEl.querySelector(GRID)) draw();
});
