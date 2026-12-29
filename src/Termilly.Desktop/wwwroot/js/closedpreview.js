// @ts-check
// The popup beside a row of Recently closed Agents (research/mockups/closed-agent-preview, E): how the agent ended, its
// first prompt and its answer, its commits and the files they changed most. An icon at the row's right edge opens it, as
// a click on the rest of the row folds its steps (js/closedsteps.js). The host reads it from the agent's own files and
// git, only once it opens.

import { emit, EVENTS, DEFAULT_TAB_TITLE, state } from './store.js';
import { request, send } from './host.js';
import { PAGE } from './protocol.js';
import { escapeHtml, formatTime, formatWhen, badgeHtml } from './ui.js';
import { targetOf } from './dom.js';
import { MINUTE_MS } from './util.js';
import { describeTook } from './schedulerules.js';
import { SIDE, openPopover, closePopover, placeAgain } from './popups.js';
import { markdownHtml, plainWordsHtml, LINK_HREF } from './markdown.js';
import { GIT_TAB } from './gitwindowstate.js';
import { savedAgentSession } from './agentsession.js';
import { missingNote, onServer } from './closedchats.js';
import { closedTerminal } from './closedterminals.js';
import { conversationOf, endOf, REOPEN_LABEL } from './closedsteps.js';

/** @typedef {import('./searchresults.js').HistoryEntry} HistoryEntry */
/** @typedef {{ path: string, added: number, removed: number }} ChangedFile */
/** hash and files: null when git doesn't have the commit. @typedef {{ text: string, at: number | null, hash: string | null, files: ChangedFile[] | null }} Commit */
/** What the host read (C#: ConversationPreview). @typedef {{ prompts: number, prompt: string | null, promptAt: number | null, answer: string | null, commits: Commit[] }} Preview */

/** The icon in a closed agent's row, by its entry's id. */
export const PREVIEW = 'data-closed-preview';
/** What a click in the popup does. */
const ACT = 'data-cp-act';
const ACTS = Object.freeze({ more: 'more', files: 'files', reopen: 'reopen', changes: 'changes' });
const FOLD = 'cp-fold';
/** One whose three lines leave out a heading, a table or code: it always has Show all. */
const SHORTENED = 'cp-short';
const ROW = '.closed-row';
/** The row whose popup is open (js/sidebargroups.js draws it so too). */
export const PREVIEWED = 'previewed';
const FILES_SHOWN = 5;
const BAR_PX = 60;
// Whole pixels at 16px.
const ICON = '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M4.5 5.5h7M4.5 8.5h7M4.5 11.5h4"/></svg>';

/** The popup that's open: whose, where its row was, and what its Reopen does. @type {{ id: string, el: HTMLElement, at: DOMRect, reopen: (id: string) => void } | null} */
let shown = null;
/** Whose popup was open as the mouse went down: that closes it, before the click on its icon would. @type {string | null} */
let pressed = null;
/** What the host answered, by entry: a closed agent says nothing new. @type {Map<string, Preview>} */
const read = new Map();

document.addEventListener('pointerdown', () => { pressed = shown?.id ?? null; }, true);

/** @param {HistoryEntry} entry */
export const previewShown = entry => shown?.id === entry.id;

/** The icon, which takes the time's place while its row is pointed at. @param {HistoryEntry} entry */
export const previewIconHtml = entry => `<span class="closed-see" ${PREVIEW}="${escapeHtml(entry.id)}" role="button" title="Preview">${ICON}</span>`;

/**
 * A click on a row's icon: opens its popup, or closes it.
 * @param {string} id @param {HTMLElement} from what was clicked, in the row
 * @param {(id: string) => void} reopen
 */
export function togglePreview(id, from, reopen) {
  const wasOpen = (pressed ?? shown?.id) === id;
  pressed = null;
  if (shown) closePopover(shown.el);
  const entry = closedTerminal(id);
  if (wasOpen || !entry) return;
  const el = Object.assign(document.createElement('section'), { className: 'popover closed-preview' });
  el.setAttribute('aria-label', `Preview of ${nameOf(entry)}`);
  el.addEventListener('click', onClick);
  const row = from.closest(ROW), at = (row ?? from).getBoundingClientRect();
  el.innerHTML = previewHtml(entry, read.get(id));
  openPopover(el, at, { side: SIDE.right, dynamic: true, onClose: closed });
  shown = { id, el, at, reopen };
  row?.classList.add(PREVIEWED);
  fit();
  void ask(entry);
}

/** Not by drawing the list again: it closes as the mouse goes down, and the row under it must still be there for the click. */
function closed() {
  shown = null;
  document.querySelector(`${ROW}.${PREVIEWED}`)?.classList.remove(PREVIEWED);
}

/** @param {HistoryEntry} entry */
async function ask(entry) {
  const saved = savedAgentSession(entry);
  if (!saved || onServer(entry) || read.has(entry.id)) return;
  const answer = await request(PAGE.conversationsPreviewread, { of: conversationOf(entry, saved), repo: repoOfEntry(entry) });
  const found = /** @type {Preview | null} */ (answer.found ?? null);
  if (found) read.set(entry.id, found);
  if (shown?.id !== entry.id) return;
  shown.el.innerHTML = previewHtml(entry, found);
  fit();
}

/** Where its commits are: a worktree of its own may be gone, its repository isn't. @param {HistoryEntry} entry */
const repoOfEntry = entry => entry.worktree?.repo ?? entry.cwd ?? null;

/** Show all only where a text is cut off, and the popup beside its row again: it grew. */
function fit() {
  if (!shown) return;
  for (const fold of shown.el.querySelectorAll(`.${FOLD}`)) {
    const text = /** @type {HTMLElement} */ (fold.querySelector('.cp-clamp'));
    /** @type {HTMLElement} */ (fold.querySelector('.cp-more')).hidden = !fold.classList.contains(SHORTENED) && text.scrollHeight <= text.clientHeight + 1;
  }
  placeAgain(shown.el, shown.at);
}

/** @param {MouseEvent} e */
function onClick(e) {
  if (!shown) return;
  const target = targetOf(e), { id, el, at, reopen } = shown;
  const link = target.closest(`[${LINK_HREF}]`)?.getAttribute(LINK_HREF);
  if (link) return void send(PAGE.openUrl, { url: link });
  const button = target.closest(`[${ACT}]`), act = button?.getAttribute(ACT);
  if (act === ACTS.more) {
    const open = /** @type {Element} */ (button?.parentElement).classList.toggle('open');
    /** @type {Element} */ (button).textContent = open ? 'Show less' : 'Show all';
    placeAgain(el, at);
  } else if (act === ACTS.files) {
    button?.parentElement?.classList.add('cp-all');
    placeAgain(el, at);
  } else if (act === ACTS.reopen) {
    closePopover(el);
    reopen(id);
  } else if (act === ACTS.changes) showChanges(id);
}

/** The Git window's History, at its last commit. @param {string} id */
function showChanges(id) {
  const entry = closedTerminal(id), last = lastCommit(read.get(id));
  if (entry && last?.hash) emit(EVENTS.openGit, { folder: repoOfEntry(entry), show: GIT_TAB.history, commit: { hash: last.hash } });
}

/** The newest commit git has. @param {Preview | null | undefined} found */
const lastCommit = found => found?.commits.findLast(c => c.hash);

/** @param {HistoryEntry} entry */
const nameOf = entry => entry.customName ?? entry.name ?? DEFAULT_TAB_TITLE;
const plural = (/** @type {number} */ n) => (n === 1 ? '' : 's');
const filesText = (/** @type {number} */ n) => `${n} file${plural(n)}`;

/** The lines files gained and lost. @param {ChangedFile[]} files */
function linesHtml(files) {
  const sum = (/** @type {'added' | 'removed'} */ which) => files.reduce((n, f) => n + f[which], 0);
  return `<span class="cp-nums"><span class="cp-added">+${sum('added')}</span> <span class="cp-removed">-${sum('removed')}</span></span>`;
}

/** Every file its commits changed once, the most changed first. @param {Commit[]} commits @returns {ChangedFile[]} */
export function changedFiles(commits) {
  /** @type {Map<string, ChangedFile>} */
  const all = new Map();
  for (const { path, added, removed } of commits.flatMap(c => c.files ?? [])) {
    const before = all.get(path);
    all.set(path, { path, added: added + (before?.added ?? 0), removed: removed + (before?.removed ?? 0) });
  }
  return [...all.values()].sort((a, b) => b.added + b.removed - a.added - a.removed);
}

/** @param {HistoryEntry} entry @param {ChangedFile[]} files */
function headHtml(entry, files) {
  const end = endOf(entry), minutes = entry.startedAt ? Math.round((entry.closedAt - entry.startedAt) / MINUTE_MS) : 0;
  const facts = [entry.wsName ? escapeHtml(entry.wsName) : '', escapeHtml(formatWhen(entry.closedAt)), minutes > 0 ? describeTook(minutes * MINUTE_MS) : '',
    files.length ? `${filesText(files.length)} ${linesHtml(files)}` : ''].filter(Boolean);
  return `<div class="cp-head">${badgeHtml(state.profiles.find(p => p.id === entry.profile) ?? null)}<b>${escapeHtml(nameOf(entry))}</b>`
    + `<span class="cp-end ${end.kind}">${end.text}</span><div class="cp-facts">${facts.map(fact => `<span>${fact}</span>`).join('')}</div></div>`;
}

/** @param {string} title @param {string} end @param {string} body */
const partHtml = (title, end, body) => `<div class="cp-part"><div class="cp-cap"><span>${title}</span><span>${end}</span></div>${body}</div>`;

/**
 * Three lines of a text at most, and the rest on Show all.
 * @param {string} brief @param {string} [whole] all of it, when that's drawn another way @param {boolean} [shortened] brief leaves some of it out
 */
const foldHtml = (brief, whole = '', shortened = false) => `<div class="${FOLD}${whole ? ' has-whole' : ''}${shortened ? ` ${SHORTENED}` : ''}">${brief}${whole}<button class="cp-more" ${ACT}="${ACTS.more}" hidden>Show all</button></div>`;

/** @param {Preview} found */
const promptHtml = found => partHtml(found.prompts > 1 ? `First prompt of ${found.prompts}` : 'First prompt', found.promptAt === null ? '' : escapeHtml(formatTime(found.promptAt)),
  foldHtml(`<p class="cp-clamp cp-you">${escapeHtml(found.prompt ?? '')}</p>`));

/** A block of code, a heading or a table's row: none reads as part of a sentence. */
const NOT_SENTENCES = /^ {0,3}(`{3,}|~{3,})[^]*?^ {0,3}\1.*$|^ {0,3}(?:#{1,6}[ \t]|\|).*$/gm;

/** In short its sentences alone, as a table or a list can't be cut after three lines. @param {string} answer */
function answerHtml(answer) {
  const sentences = answer.replace(NOT_SENTENCES, '').trim();
  return partHtml('Answer', '', foldHtml(`<p class="cp-clamp">${plainWordsHtml(sentences || answer)}</p>`, `<div class="cp-whole gh-md">${markdownHtml(answer)}</div>`,
    sentences.length > 0 && sentences !== answer.trim()));
}

/** @param {Commit[]} commits */
const commitsHtml = commits => partHtml('Key changes', `${commits.length} commit${plural(commits.length)}`,
  commits.map(c => `<div class="cp-line"><span class="cp-words">${escapeHtml(c.text)}</span>${c.files?.length ? linesHtml(c.files) : ''}</div>`).join(''));

/** @param {ChangedFile} file @param {number} most the lines of the file changed most @param {boolean} rest one listed only on a click */
function fileHtml(file, most, rest) {
  const px = (/** @type {number} */ n) => Math.round((n / Math.max(1, most)) * BAR_PX);
  return `<div class="cp-line cp-file${rest ? ' cp-rest' : ''}"><span class="cp-words" title="${escapeHtml(file.path)}">${escapeHtml(file.path.slice(file.path.lastIndexOf('/') + 1))}</span>${linesHtml([file])}`
    + `<span class="cp-bar"><i style="width:${px(file.added)}px"></i><i style="width:${px(file.removed)}px"></i></span></div>`;
}

/** @param {ChangedFile[]} files */
function filesHtml(files) {
  const most = files[0].added + files[0].removed, more = files.length - FILES_SHOWN;
  return partHtml('Most changed files', filesText(files.length), `<div class="cp-files">${files.map((f, i) => fileHtml(f, most, i >= FILES_SHOWN)).join('')}`
    + `${more > 0 ? `<button class="cp-more" ${ACT}="${ACTS.files}">${more} more</button>` : ''}</div>`);
}

/** @param {HistoryEntry} entry @param {Preview | null | undefined} found */
const footHtml = (entry, found) => `<div class="cp-foot"><button class="btn small primary" ${ACT}="${ACTS.reopen}">${REOPEN_LABEL}</button>`
  + `${lastCommit(found) ? `<button class="btn small" ${ACT}="${ACTS.changes}">See changes</button>` : ''}`
  + `${entry.startedBy ? `<span class="cp-from" title="${escapeHtml(entry.startedBy.name)}">Split from ${escapeHtml(entry.startedBy.name)}</span>` : ''}</div>`;

/** @param {string} text */
const noteHtml = text => `<div class="cp-part cp-note">${text}</div>`;

/** The popup. found: undefined while it's read, null when it isn't on this computer. @param {HistoryEntry} entry @param {Preview | null | undefined} found */
function previewHtml(entry, found) {
  const files = changedFiles(found?.commits ?? []);
  const around = (/** @type {string} */ body) => headHtml(entry, files) + body + footHtml(entry, found);
  if (onServer(entry) || found === null) return around(noteHtml(missingNote(entry)));
  if (!found) return around(noteHtml('Loading…'));
  if (!found.prompts) return around(noteHtml('Closed before anything was asked.'));
  const said = promptHtml(found) + (found.answer ? answerHtml(found.answer) : '');
  const made = (found.commits.length ? commitsHtml(found.commits) : '') + (files.length ? filesHtml(files) : '');
  return around(`<div class="cp-cols${made ? '' : ' one'}"><div>${said}</div>${made ? `<div>${made}</div>` : ''}</div>`);
}
