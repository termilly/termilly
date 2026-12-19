// @ts-check
// Settings › Agents › Guides (research/mockups/agent-guides, A): one row per guide (js/guiderules.js), with when it's
// used and whose it is; a row opens its text under it, as a team member's instructions do in Settings › Teams. This
// computer's are settings; This repository's are the workspace repository's .termilly/guides files (js/guides.js).
// Termilly's own part shows folded and locked. Typing saves and changes only the chip, Reset and the notice, so the
// caret stays where it is.

import { state, wsById, GROUPS } from '../store.js';
import { escapeHtml, ICONS } from '../ui.js';
import { targetOf } from '../dom.js';
import { updateSettings } from '../preferences.js';
import { readGuides, repoGuide, saveRepoGuideSoon, saveRepoGuide } from '../guides.js';
import { showToast, TOAST } from '../toasts.js';
import { SETTING_VALUES } from '../constants.js';
import { GUIDE, GUIDE_NAMES, GUIDE_STATE, DEFAULTS, EARLIER, guideState, editOf, worktreeLine } from '../guiderules.js';
import { WORKER_BRIEF } from '../workerrules.js';
import { REVIEW_RULES } from '../worktreereviewrules.js';
import { SECTION, redrawIfShowing } from './page.js';
import { row } from './controls.js';

/** Where an open guide's text is kept. */
const SCOPE = Object.freeze({ computer: 'computer', repo: 'repo' });
const SCOPE_LABEL = { [SCOPE.computer]: 'This computer', [SCOPE.repo]: 'This repository' };
/** Termilly's own part of each guide, shown locked; none for every agent's. @type {Record<string, string>} */
const LOCKED = {
  [GUIDE.worktree]: worktreeLine({ folder: '{folder}', branch: '{branch}', base: '{base}' }),
  [GUIDE.worker]: WORKER_BRIEF,
  [GUIDE.reviewer]: REVIEW_RULES,
};
const LOCKED_NOTE = 'It’s what Termilly’s tools run on, so it can’t be changed.';
/** How many lines the text shows at least. */
const MIN_LINES = 3;
/** The open guide's text and what's under its row. */
const EDITOR = '.gd-editor';
const ATTR = Object.freeze({ notice: 'data-guide-notice', row: 'data-guide', scope: 'data-guide-scope', text: 'data-guide-text', reset: 'data-guide-reset', keep: 'data-guide-keep', contract: 'data-guide-contract', teams: 'data-show-section' });

/** The guide that's open, which of its texts, whether Termilly's part is unfolded; and the workspace's repository. */
const open = { kind: '', scope: /** @type {string} */ (SCOPE.computer), contract: false };
const repo = { root: /** @type {string | null} */ (null) };

const edits = () => state.settings.agents.guides ?? {};
const stateOf = (/** @type {string} */ kind) => guideState({ kind, edit: edits()[kind] ?? null, repo: repoGuide(repo.root, kind) });
const chipHtml = (/** @type {string} */ st) =>
  `<span class="tm-instr-chip${st === GUIDE_STATE.edited || st === GUIDE_STATE.repo ? ' edited' : st === GUIDE_STATE.changed ? ' changed' : ''}">${st}</span>`;

/** The text an open guide shows: the user's or ours for this computer, the repository's file for it. @param {string} kind */
function textOf(kind) {
  if (open.scope === SCOPE.repo) return repoGuide(repo.root, kind) ?? '';
  const edit = edits()[kind];
  return edit ? edit.text : DEFAULTS[kind].text;
}

/** Ours changed since the user's edit: what it was and is, with Keep mine and Use the new default. @param {string} kind */
function noticeHtml(kind) {
  const ours = DEFAULTS[kind];
  const was = EARLIER[kind]?.[edits()[kind]?.version ?? 0];
  return `<div class="tm-notice" ${ATTR.notice}><span class="tm-notice-dot"></span><div><b>Our default changed in ${escapeHtml(ours.release)} since you edited this.</b> Yours is still used.
    <div class="tm-diff">${was ? `<div class="del">- ${escapeHtml(was)}</div>` : ''}<div class="add">+ ${escapeHtml(ours.text)}</div></div></div>
    <div class="tm-notice-btns"><button class="btn small" ${ATTR.keep}>Keep mine</button><button class="btn small primary" ${ATTR.reset}>Use the new default</button></div></div>`;
}

/** Termilly's part, folded to one row until it's asked for. @param {string} kind */
function lockedHtml(kind) {
  const text = LOCKED[kind];
  if (!text) return '';
  return `<div class="tm-contract"><button type="button" class="tm-contract-head" ${ATTR.contract} aria-expanded="${open.contract}">${ICONS.lock}<b>Termilly adds this</b>
    <span>${LOCKED_NOTE}</span><span class="tm-caret">${open.contract ? ICONS.chevronUp : ICONS.chevronDown}</span></button>
    <div class="tm-contract-body"${open.contract ? '' : ' hidden'}><p>${escapeHtml(text)}</p></div></div>`;
}

/** What Reset does here, when there's something to reset. @param {string} kind */
function resetHtml(kind) {
  const shown = open.scope === SCOPE.repo ? !!repoGuide(repo.root, kind) : !!edits()[kind];
  const label = open.scope === SCOPE.repo ? 'Use this computer’s' : 'Reset to default';
  return `<button class="btn small" ${ATTR.reset}${shown ? '' : ' hidden'}>${ICONS.reset}${label}</button>`;
}

/** The open guide's text, under its row. @param {string} kind */
function editorHtml(kind) {
  const inRepo = open.scope === SCOPE.repo;
  const scopes = Object.values(SCOPE).map(s => `<button type="button" ${ATTR.scope}="${s}" class="${s === open.scope ? 'on' : ''}"${s === SCOPE.repo && !repo.root ? ' disabled' : ''}>${SCOPE_LABEL[s]}</button>`).join('');
  const text = textOf(kind);
  const placeholder = inRepo ? (edits()[kind]?.text ?? DEFAULTS[kind].text) || 'Nothing here: this computer’s is used.' : 'Nothing for this one.';
  const hint = inRepo ? '<p class="tm-hint">Used in this repository in place of this computer’s.</p>'
    : repo.root ? '' : '<p class="tm-hint">This repository: the workspace’s folder isn’t in a git repository.</p>';
  return `<div class="tm-editor gd-editor"><div class="tm-ed-head"><span class="seg gd-scope">${scopes}</span>
    ${inRepo ? `<span class="gd-path">.termilly/guides/${escapeHtml(kind)}.md</span>` : ''}${resetHtml(kind)}</div>
    ${!inRepo && stateOf(kind) === GUIDE_STATE.changed ? noticeHtml(kind) : ''}
    <textarea class="field tm-text" ${ATTR.text}="${escapeHtml(kind)}" aria-label="${escapeHtml(GUIDE_NAMES[kind].name)}" rows="${Math.max(MIN_LINES, text.split('\n').length + 1)}" maxlength="${SETTING_VALUES.guideText.maxLength}" spellcheck="false" placeholder="${escapeHtml(placeholder)}">
${escapeHtml(text)}</textarea>${hint}${lockedHtml(kind)}</div>`;
}

/** A guide's row, and its text under it when it's the open one. @param {string} kind */
function guideHtml(kind) {
  const isOpen = open.kind === kind;
  const { name, when } = GUIDE_NAMES[kind];
  return `<div class="tm-mem-row gd-row${isOpen ? ' open' : ''}" ${ATTR.row}="${kind}" role="button" tabindex="0" aria-expanded="${isOpen}">
    <div class="gd-name"><b>${name}</b><span>${when}</span></div>${chipHtml(stateOf(kind))}<span class="tm-caret">${isOpen ? ICONS.chevronUp : ICONS.chevronDown}</span></div>
    ${isOpen ? editorHtml(kind) : ''}`;
}

/** The Guides group's rows. */
export const guidesHtml = () => '<p class="gd-intro">What Termilly tells the agents it starts, the same for Claude, Codex, Copilot and OpenCode. Your CLAUDE.md and AGENTS.md stay as they are.</p>'
  + GUIDE.all.map(guideHtml).join('')
  + row('Team members', 'Each member’s instructions are with its team.', `<button class="btn small" ${ATTR.teams}="${SECTION.teams}">${ICONS.agents}Open Teams</button>`);

/** The read under way. @type {Promise<void> | null} */
let refreshing = null;

/** Settings opened on Agents, or switched to it; opened straight on it is both, and reads once. */
export const refreshGuides = () => { refreshing ??= readShown().finally(() => { refreshing = null; }); };

/** The workspace's repository's guides, read afresh; drawn again only when they say something else. */
async function readShown() {
  const drawn = guidesHtml();
  const ws = wsById(state.activeId);
  const root = await readGuides(ws?.cwd);
  repo.root = root;
  if (!root && open.scope === SCOPE.repo) open.scope = SCOPE.computer;
  if (guidesHtml() !== drawn) redrawIfShowing(SECTION.agents);
}

/** Keeps the user's text for this computer: none when it's ours. @param {string} kind @param {string} text */
function saveComputer(kind, text) {
  const rest = Object.fromEntries(Object.entries(edits()).filter(([k]) => k !== kind));
  const edit = editOf(kind, text);
  updateSettings(GROUPS.agents, { guides: edit ? { ...rest, [kind]: edit } : rest });
}

/** The repository's file couldn't be written: the text stays as typed, and the user is told. @param {string} why */
const notSaved = why => void showToast({ text: `The guide couldn’t be saved: ${why}`, state: TOAST.failed });

/** Writes the repository's file a moment after the last key. @param {string} kind @param {string} text */
function saveRepoSoon(kind, text) {
  const root = repo.root;
  if (!root) return;
  // Known at once, so the chip says so; written to the file once the typing stops.
  saveRepoGuideSoon(root, kind, text, notSaved);
}

/**
 * The chip, Reset and the notice follow the text in place.
 * @param {HTMLElement} field
 * @param {string} kind
 */
function followText(field, kind) {
  const form = field.closest('.set-group');
  const chip = form?.querySelector(`[${ATTR.row}="${kind}"] .tm-instr-chip`);
  if (chip) chip.outerHTML = chipHtml(stateOf(kind));
  const editor = field.closest(EDITOR);
  const reset = editor?.querySelector(`.tm-ed-head [${ATTR.reset}]`);
  reset?.toggleAttribute('hidden', open.scope === SCOPE.repo ? !repoGuide(repo.root, kind) : !edits()[kind]);
  if (stateOf(kind) !== GUIDE_STATE.changed) editor?.querySelector(`[${ATTR.notice}]`)?.remove();
}

/** Typing in a guide's text saves it. @param {Event} e */
export function guidesInput(e) {
  const field = /** @type {HTMLTextAreaElement} */ (e.target);
  const kind = field.getAttribute?.(ATTR.text);
  if (!kind) return false;
  if (open.scope === SCOPE.repo) saveRepoSoon(kind, field.value);
  else saveComputer(kind, field.value);
  followText(field, kind);
  return true;
}

/**
 * Resets what's shown: this computer's to ours, or the repository's file away (this computer's is used there again).
 * @param {string} kind
 */
function reset(kind) {
  if (open.scope === SCOPE.repo && repo.root) void saveRepoGuide(repo.root, kind, '').then(error => error && notSaved(error));
  else saveComputer(kind, DEFAULTS[kind].text);
  redrawIfShowing(SECTION.agents);
}

/** Keep mine: the user's text stays, made from ours as it is now, so the notice goes. @param {string} kind */
function keepMine(kind) {
  const edit = edits()[kind];
  if (edit) updateSettings(GROUPS.agents, { guides: { ...edits(), [kind]: { ...edit, version: DEFAULTS[kind].version } } });
  redrawIfShowing(SECTION.agents);
}

/** Clicks in the Guides group: a row, a scope, Reset, Keep mine, Termilly's part. @param {MouseEvent} e */
export function guidesClick(e) {
  const target = targetOf(e);
  const scope = target.closest(`[${ATTR.scope}]`)?.getAttribute(ATTR.scope);
  if (scope) return void choose(() => { open.scope = scope; });
  if (target.closest(`[${ATTR.contract}]`)) return void choose(() => { open.contract = !open.contract; });
  if (target.closest(`[${ATTR.reset}]`)) return void choose(() => reset(open.kind));
  if (target.closest(`[${ATTR.keep}]`)) return void choose(() => keepMine(open.kind));
  const kind = target.closest(`[${ATTR.row}]`)?.getAttribute(ATTR.row);
  if (!kind) return false;
  return choose(() => { open.kind = open.kind === kind ? '' : kind; });
}

/** Does it and draws the page again; true: the click was the group's. @param {() => void} change */
function choose(change) {
  change();
  redrawIfShowing(SECTION.agents);
  return true;
}
