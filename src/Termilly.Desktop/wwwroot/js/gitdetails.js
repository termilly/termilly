// @ts-check
// What the Git window's right side shows for a commit and a branch (js/gitwindow.js): a commit's message, people,
// parents, its checks on GitHub and the files it changed (their diffs below, js/gitcommitdiffs.js), with Undo this commit while it
// isn't pushed; a branch's place and its latest commits.

import { PAGE } from './protocol.js';
import { escapeHtml, highlight, ICONS } from './ui.js';
import { find, targetOf } from './dom.js';
import { ITEM, found, ago } from './gitsearch.js';
import { refChips } from './githistory.js';
import { checksSlotHtml, fillChecks, checksClicked } from './gitchecks.js';
import { undoCommit } from './gitwrite.js';
import { gw, ask, repoNow } from './gitwindowstate.js';
import { els, useRight, onGitHub } from './gitwindowparts.js';
import { writeContext, checksContext } from './gitcontexts.js';
import { showFileDiffs, goToFile, stayHere, COMMIT_PAGE, FILE_DIFFS } from './gitcommitdiffs.js';
import { splitPath } from './gitfolders.js';
import { FOLD_ARROW } from './gitfilebar.js';
import { isFolded, toggleFold } from './gitfolds.js';
import { systemClipboard } from './sysclipboard.js';

/** @typedef {import('./gitwindowstate.js').Branch} Branch */
/** @typedef {import('./gitwindowstate.js').Commit} Commit */
/** @typedef {import('./gitwindowstate.js').CommitDetail} CommitDetail */

/** Commits shown in a branch's latest commits. */
const BRANCH_LOG_COMMITS = 50;
/** How long Copy shows that it did. */
const COPIED_MS = 1200;
const COPIED_ICON = '<svg viewBox="0 0 16 16"><path d="M4 8.5l2.5 2.5L12 5.5"/></svg>';
/** How much of a commit's hash its page says. */
const HASH_LENGTH = 8;
/** A commit's list of files, folded or not: kept with Changes' sections (js/gitfolds.js). */
const FILES_FOLD = 'commit-files';
const FILES_SHUT = 'shut';
const UNDO_COMMIT_LABEL = 'Undo this commit';
const { rightEl } = els;

/**
 * Switching to a branch: a remote one becomes a local branch that tracks it.
 * @param {Branch} b
 */
export const switchLabel = b => (b.remote ? `Switch to ${b.name.replace(/^[^/]+\//, '')} (tracking ${b.name})` : `Switch to ${b.name}`);

/**
 * Whether a commit can be undone here: the one the branch is on (as the status says, not History's list, which a
 * refresh can be loading again), not pushed yet (the host checks no remote has it).
 * @param {string} hash
 */
const canUndo = hash => !!gw.repo && !gw.repo.detached && gw.repo.head === hash && (!gw.repo.upstream || !!gw.repo.ahead);

/** @param {number} added @param {number} removed */
const countsHtml = (added, removed) => `<span class="pv-plus">+${added}</span> <span class="pv-minus">−${removed}</span>`;

/**
 * A commit's files, each to go to below.
 * @param {CommitDetail} c
 */
const filesHtml = c => c.files.map((f, i) => {
  const counts = !c.counted ? '' : f.added == null ? '<span class="gw-binary">binary</span>' : countsHtml(f.added, f.removed ?? 0);
  const { dir, name } = splitPath(f.path);
  return `<div class="cw-row gw-file" data-commit-file="${i}" title="${escapeHtml(f.oldPath ? `${f.oldPath} → ${f.path}` : f.path)}">`
    + `<span class="gw-status" data-s="${f.status}">${escapeHtml(f.status)}</span><span class="cw-name">${escapeHtml(name)}</span><span class="gw-dir"><bdi>${escapeHtml(dir)}</bdi></span>`
    + `<span class="gw-counts">${counts}</span></div>`;
}).join('') + (c.totalFiles > c.files.length
  ? `<div class="gw-empty">The first ${c.files.length.toLocaleString()} of ${c.totalFiles.toLocaleString()} files.</div>` : '');

/** How many files a commit changed, with all their lines where every file is counted; it folds their list. @param {CommitDetail} c */
function filesHeadHtml(c) {
  const open = !isFolded(FILES_FOLD);
  const sum = (/** @type {'added' | 'removed'} */ key) => c.files.reduce((all, f) => all + (f[key] ?? 0), 0);
  const counts = c.counted && c.totalFiles === c.files.length ? `<span class="gw-counts">${countsHtml(sum('added'), sum('removed'))}</span>` : '';
  return `<button class="gw-files-head${open ? '' : ` ${FILES_SHUT}`}" data-fold-files aria-expanded="${open}">${FOLD_ARROW}${c.totalFiles.toLocaleString()} ${c.totalFiles === 1 ? 'file' : 'files'} changed${counts}</button>`;
}

/** A commit's page, which scrolls as one: what's over its files, the list of them, then their diffs. @param {CommitDetail} c @param {string} [over] */
const commitPageHtml = (c, over = '') => `<div class="${COMMIT_PAGE.slice(1)}">${over}${c.files.length ? filesHeadHtml(c) : ''}
    <div class="gw-commit-files">${c.files.length ? filesHtml(c) : '<div class="gw-empty">No files changed.</div>'}</div>
    <div class="${FILE_DIFFS.slice(1)}"></div></div>`;

/** Folds a commit's list of files, or opens it: every commit's from here on. @param {HTMLElement} head */
function foldFiles(head) {
  stayHere();
  toggleFold(FILES_FOLD);
  head.classList.toggle(FILES_SHUT, isFolded(FILES_FOLD));
  head.setAttribute('aria-expanded', String(!isFolded(FILES_FOLD)));
}

/**
 * The files' diffs, from the first one (or the one asked for).
 * @param {HTMLElement} el
 * @param {CommitDetail} c
 * @param {string | null} path
 */
const openCommitFile = (el, c, path) => showFileDiffs(find(el, FILE_DIFFS), find(el, '.gw-commit-files'), c, path);

/**
 * What a commit changed (or, with `since`, everything from that commit to it), in a place of its own on the right side: a
 * pull request's files. The place taken away meanwhile gets nothing.
 * @param {HTMLElement} el
 * @param {string} hash
 * @param {string} [since]
 */
export async function showChangesIn(el, hash, since) {
  /** @type {CommitDetail} */
  const c = await ask(PAGE.gitviewCommit, { root: repoNow().root, hash, since });
  if (!el.isConnected) return;
  gw.currentCommit = { ...c, since };
  el.innerHTML = commitPageHtml(c);
  openCommitFile(el, gw.currentCommit, null);
}

/**
 * A commit's head: its message (what a search found marked), people, date, hash and parents.
 * @param {CommitDetail} c
 */
function commitInfoHtml(c) {
  const [subject, ...body] = c.message.split('\n');
  const needle = found.text.toLowerCase();
  const date = new Date(c.authorDate);
  return `<div class="gw-commit-info">
      <div class="gw-commit-subject">${subject ? highlight(subject, needle) : '(no message)'}</div>
      <div class="gw-commit-facts">
        <b>${highlight(c.author, needle)}</b>
        <span title="${escapeHtml(date.toString())}">${escapeHtml(date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))}</span>
        <span class="gw-copied-hash"><span class="gw-hash">${escapeHtml(c.hash.slice(0, HASH_LENGTH))}</span><button class="pane-btn" data-copy="${escapeHtml(c.hash)}" title="Copy the full hash" aria-label="Copy the full hash">${ICONS.copy}</button></span>
        ${c.parents.length ? `<span>Parent${c.parents.length > 1 ? 's' : ''} ${c.parents.map(p => `<button class="gw-link" data-show-commit="${escapeHtml(p)}">${escapeHtml(p.slice(0, 7))}</button>`).join(' ')}</span>` : '<span>First commit</span>'}
        ${c.committer !== c.author ? `<span>Committed by ${escapeHtml(c.committer)}</span>` : ''}
        ${canUndo(c.hash) ? `<button class="btn small gw-undo" data-undo-commit title="Takes it off the branch; its changes stay staged">${UNDO_COMMIT_LABEL}</button>` : ''}
      </div>
      ${body.join('\n').trim() ? `<pre class="gw-commit-body">${highlight(body.join('\n').trim(), needle)}</pre>` : ''}
    </div>`;
}

/**
 * The head of a whole branch's change (a team run's task): what it is, instead of its last commit's message.
 * @param {string} title
 */
const changeInfoHtml = title => `<div class="gw-commit-info"><div class="gw-commit-subject">${escapeHtml(title)}</div></div>`;

/**
 * A commit: its message, author, date and parents, the files it changed, and their diffs below, at its top or at the
 * file with `path`. While searching, what was found is marked. With `since`, everything from that commit to this
 * one, under a title of its own.
 * @param {string} hash
 * @param {{ path?: string | null, since?: string, title?: string }} [options]
 */
export async function showCommit(hash, { path = null, since = undefined, title = '' } = {}) {
  useRight(false);
  const picked = gw.selection = { kind: ITEM.commit, hash };
  rightEl.innerHTML = '<div class="gw-message">Loading</div>';
  /** @type {CommitDetail} */
  let c;
  try {
    c = await ask(PAGE.gitviewCommit, { root: repoNow().root, hash, since });
  } catch (e) {
    if (gw.selection !== picked) return;
    rightEl.innerHTML = `<div class="gw-message">${escapeHtml(/** @type {Error} */ (e).message)}</div>`;
    return;
  }
  if (gw.selection !== picked) return; // another one was picked meanwhile, or this one with another start
  gw.currentCommit = { ...c, since };
  rightEl.innerHTML = commitPageHtml(c, `${title ? changeInfoHtml(title) : commitInfoHtml(c)}${onGitHub() ? checksSlotHtml(c.hash) : ''}`);
  openCommitFile(rightEl, gw.currentCommit, path);
  if (onGitHub()) fillChecks(rightEl, c.hash, repoNow().root);
}

/**
 * A branch: where it is, how far from its upstream, and its latest commits (each opens).
 * @param {Branch} b
 */
export async function showBranch(b) {
  useRight(false);
  gw.selection = { kind: ITEM.branch, ref: b.ref };
  rightEl.innerHTML = '<div class="gw-message">Loading</div>';
  /** @type {Commit[]} */
  let list;
  try {
    list = await ask(PAGE.gitviewLog, { root: repoNow().root, skip: 0, limit: BRANCH_LOG_COMMITS, ref: b.ref });
  } catch (e) {
    rightEl.innerHTML = `<div class="gw-message">${escapeHtml(/** @type {Error} */ (e).message)}</div>`;
    return;
  }
  if (gw.selection?.ref !== b.ref) return;
  const facts = [
    b.current ? 'The checked-out branch' : b.remote ? 'A remote branch' : 'A local branch',
    b.upstream ? `tracking ${b.upstream}${b.gone ? ' (gone)' : b.ahead || b.behind ? `, ${b.ahead} ahead, ${b.behind} behind` : ', up to date'}` : '',
  ].filter(Boolean).join(', ');
  rightEl.innerHTML = `
    <div class="gw-commit-info">
      <div class="gw-commit-subject">${escapeHtml(b.name)}</div>
      <div class="gw-commit-facts"><span>${escapeHtml(facts)}</span>${b.current ? '' : `<button class="btn small" data-switch-branch>${escapeHtml(switchLabel(b))}</button>`}</div>
    </div>
    <div class="gw-branch-log">${list.map(c => `<div class="cw-row gw-commit" data-show-commit="${escapeHtml(c.hash)}">`
      + `<span class="gw-commit-main"><span class="gw-subject">${escapeHtml(c.subject || '(no message)')}</span>${refChips(c.refs)}</span>`
      + `<span class="gw-commit-meta"><span class="gw-hash">${escapeHtml(c.short)}</span><span>${escapeHtml(c.author)}</span><span>${ago(c.date)}</span></span></div>`).join('')}</div>`;
}

// A commit's buttons: its checks', a file of it, its list of files, Copy, a parent (or a branch's commit), Undo this commit.
rightEl.addEventListener('click', e => {
  if (gw.repo && checksClicked(e, checksContext())) return;
  const t = targetOf(e);
  const file = /** @type {HTMLElement | null} */ (t.closest('[data-commit-file]'));
  if (file) return void goToFile(Number(file.dataset.commitFile));
  const copy = /** @type {HTMLElement | null} */ (t.closest('[data-copy]'));
  if (copy) {
    systemClipboard().writeText(/** @type {string} */ (copy.dataset.copy));
    copy.innerHTML = COPIED_ICON;
    setTimeout(() => { copy.innerHTML = ICONS.copy; }, COPIED_MS);
    return;
  }
  const files = /** @type {HTMLElement | null} */ (t.closest('[data-fold-files]'));
  if (files) return foldFiles(files);
  const commit = /** @type {HTMLElement | null} */ (t.closest('[data-show-commit]'));
  if (commit) return void showCommit(/** @type {string} */ (commit.dataset.showCommit));
  const ctx = writeContext();
  if (ctx && gw.currentCommit && t.closest('[data-undo-commit]')) undoCommit(ctx, gw.currentCommit.message.split('\n')[0]);
});
