// @ts-check
// The done card's pull request and push dialog (research/mockups/worktrees-finish, 4; rules: js/worktreerequestrules.js).
// One dialog: where it goes, what it says, what it holds; the push is a step inside it. When the branch the agent
// started from isn't on origin, it says what pushing would publish and offers the ways out before anything is pushed.
// The Git window's own Push and Create pull request dialogs stay as they are.

import { PAGE } from './protocol.js';
import { request, send } from './host.js';
import { state, tabTitle } from './store.js';
import { escapeHtml } from './ui.js';
import { modal, FORM_DIALOG } from './dialogs.js';
import { find, field, showError } from './dom.js';
import { showToast } from './toasts.js';
import { askOn } from './gitwindowstate.js';
import { gitHubOf, askGitHub, whyNoGitHub } from './github.js';
import { PUBLISH, publishWarning, publishChoices, requestButton, foldCommits, pushedStep, openedStep, targetOf, originBranchesOf, intoChoices } from './worktreerequestrules.js';
import { count } from './worktreedonerules.js';

/** @typedef {import('./worktreedonerules.js').Work} Work */
/** @typedef {import('./worktreerequestrules.js').Commit} Commit */
/** @typedef {NonNullable<Tab['worktree']>} Worktree */

/** How the dialog ended: pushed (and opened), or the user picked a merge here after all. */
export const REQUEST_RESULT = Object.freeze({ done: 'done', mergeHere: 'merge-here' });

const FIELD = Object.freeze({ into: 'into', title: 'title', body: 'body', draft: 'draft', way: 'way', filter: 'filter' });
const LIST = 'data-commits';
const SHOW = Object.freeze({ all: 'data-show-all', fewer: 'data-show-fewer' });
/** The agent's summary goes into the description; past this it's cut. */
const MOST_BODY = 4000;
const WAYS = 'data-ways';
/** What only a request has: a merge here takes no title, description or draft. */
const REQUEST_ONLY = 'data-request-only';
/** The worktrees being pushed from a dialog: a second dialog waits for the first to end. @type {Set<string>} */
const publishing = new Set();
/** Each dialog's target look-ups, counted. @type {WeakMap<HTMLElement, number>} */
const lookups = new WeakMap();

/**
 * The agent's commits against a branch: newest first, as many as the list shows, and how many there are in all.
 * @param {Worktree} wt
 * @param {string} into
 * @returns {Promise<{ commits: Commit[], total: number }>}
 */
async function commitsOf(wt, into) {
  const m = await request(PAGE.worktreeCommits, { repo: wt.repo, branch: wt.branch, into });
  if (!m.ok) throw new Error(m.message);
  return { commits: m.commits, total: m.total };
}

/**
 * The commit list: folded, or all with the filter's matches.
 * @param {Commit[]} commits
 * @param {{ all: boolean, filter: string }} view
 */
function listHtml(commits, view) {
  const row = (/** @type {Commit} */ c) => `<div class="gw-push-commit"><span class="gw-hash">${escapeHtml(c.hash.slice(0, 7))}</span><span>${escapeHtml(c.subject)}</span></div>`;
  if (view.all) {
    const words = view.filter.trim().toLowerCase();
    const found = commits.filter(c => !words || c.subject.toLowerCase().includes(words) || c.hash.startsWith(words));
    return `<div class="wt-req-filter"><input class="field small" name="${FIELD.filter}" value="${escapeHtml(view.filter)}" placeholder="Filter commits" spellcheck="false" data-no-enter>`
      + `<button class="link-btn" ${SHOW.fewer} data-no-enter>Show fewer</button></div><div class="gw-push-list wt-req-all">${found.map(row).join('') || '<div class="dialog-sub">No commit matches.</div>'}</div>`;
  }
  const { shown, more } = foldCommits(commits);
  const rest = more ? `<div class="wt-req-more"><span>and ${more} more</span><button class="link-btn" ${SHOW.all} data-no-enter>Show all ${commits.length}</button></div>` : '';
  return `<div class="gw-push-list">${shown.map(row).join('')}${rest}</div>`;
}

/**
 * The ways out when pushing the branch would publish more than the agent's commits, the first picked; none otherwise.
 * @param {{ value: string, title: string, small: string }[]} choices
 * @param {string} warning
 */
const waysHtml = (choices, warning) => (choices.length ? `<div class="wt-req-ways"><p class="gw-warn">${escapeHtml(warning)}</p>${choices.map((c, i) =>
  `<label class="cv-route${i === 0 ? ' on' : ''}"><input type="radio" name="${FIELD.way}" value="${c.value}"${i === 0 ? ' checked' : ''}>`
  + `<span class="cv-route-text"><span class="cv-route-title">${escapeHtml(c.title)}</span><span class="cv-route-small">${escapeHtml(c.small)}</span></span></label>`).join('')}</div>` : '');

/**
 * The dialog's inside.
 * @param {{ wt: Worktree, work: Work, pushOnly: boolean, isPublic: boolean, into: string, targets: string[], title: string, body: string, commits: Commit[],
 *   choices: { value: string, title: string, small: string }[], warning: string }} v
 */
function dialogHtml(v) {
  const where = v.pushOnly ? 'To origin, a new branch there' : `${escapeHtml(v.wt.branch)} on origin`;
  const ways = `<div ${WAYS}>${waysHtml(v.choices, v.warning)}</div>`;
  const request = v.pushOnly ? '' : `<label class="dialog-field" ${REQUEST_ONLY}>Title<input class="field" name="${FIELD.title}" value="${escapeHtml(v.title)}" autofocus></label>
    <label class="dialog-field" ${REQUEST_ONLY}>Description<textarea class="field" name="${FIELD.body}" rows="5">${escapeHtml(v.body)}</textarea></label>`;
  return `<h3>${v.pushOnly ? `Push ${escapeHtml(v.wt.branch)}` : 'Open a pull request'}</h3>
    <p class="dialog-sub">${where}${v.isPublic ? ', <span class="gw-warn">a public repository</span>' : ''}</p>
    ${v.pushOnly ? '' : `<label class="dialog-field" data-no-enter>Into<select class="field" name="${FIELD.into}" aria-label="Into">${v.targets.map(name =>
    `<option${name === v.into ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('')}</select></label>`}
    ${ways}${request}
    <div class="dialog-field">${count(v.commits.length, 'commit')}</div><div ${LIST}>${listHtml(v.commits, { all: false, filter: '' })}</div>
    ${v.pushOnly ? '' : `<label class="dialog-check" ${REQUEST_ONLY}><input type="checkbox" name="${FIELD.draft}"${state.settings.agents.draftPullRequests ? ' checked' : ''}> Draft</label>`}
    <div class="wt-req-steps" hidden></div>
    <p class="dialog-error" data-error hidden></p>
    <div class="dialog-actions">
      <button class="btn" data-cancel data-no-enter>Cancel</button>
      <button class="btn primary" data-ok>${requestButton(null, v.pushOnly)}</button>
    </div>`;
}

/**
 * What the dialog is drawn from: GitHub, the target, the agent's commits, and the ways out when the base isn't on origin.
 * @param {Tab} tab
 * @param {Worktree} wt
 * @param {Work} work
 * @param {boolean} pushOnly
 */
async function lookUp(tab, wt, work, pushOnly) {
  const github = await gitHubOf(wt.repo);
  const onOrigin = originBranchesOf(await askOn(null, PAGE.gitviewBranches, { root: wt.repo }));
  const target = targetOf(onOrigin, { defaultBranch: github.defaultBranch, base: work.base, baseOnRemote: !!work.baseOnRemote });
  // As it is: origin has the base with all its commits, or has nothing yet (so there is nothing of its to leave out).
  const asItIs = target === null || (!!work.baseOnRemote && !work.ahead);
  const into = target ?? work.base;
  const { commits, total: agentCommits } = await commitsOf(wt, work.base);
  const total = asItIs ? agentCommits : (await commitsOf(wt, `origin/${into}`)).total;
  const publish = { branch: wt.branch, base: work.base, into, agentCommits, total, baseOnOrigin: !!work.baseOnRemote, head: commits[0]?.hash ?? '' };
  const summary = (tab.agent?.message ?? tab.agentReply?.text ?? '').trim().slice(0, MOST_BODY);
  return {
    github, publish, view: {
      wt, work, pushOnly, isPublic: !!github.isPublic, into, targets: intoChoices(onOrigin, { into, branch: wt.branch }), commits, body: summary,
      title: commits.length === 1 ? commits[0].subject : tabTitle(tab),
      choices: asItIs ? [] : publishChoices(publish, pushOnly), warning: asItIs ? '' : publishWarning(publish, pushOnly),
    }, asItIs,
  };
}

/**
 * Opens the dialog: a pull request (pushOnly false) or a push of the branch only. Resolves with how it ended, or null
 * when it was cancelled or can't be offered.
 * @param {Tab} tab
 * @param {Worktree} wt
 * @param {Work} work
 * @param {Document} doc
 * @param {{ pushOnly: boolean, failed?: (message: string) => void }} how failed: told why it can't be offered (the card says it)
 */
export async function openRequest(tab, wt, work, doc, { pushOnly, failed = message => showToast({ text: message }, doc) }) {
  if (publishing.has(wt.path)) {
    failed(`${wt.branch} is being pushed.`);
    return null;
  }
  /** @type {Awaited<ReturnType<typeof lookUp>>} */
  let found;
  try {
    found = await lookUp(tab, wt, work, pushOnly);
  } catch (e) {
    // Without what would be pushed, nothing is offered: a guess could publish more than the agent's work.
    failed(/** @type {Error} */ (e).message);
    return null;
  }
  const { github, publish, view, asItIs } = found;
  if (!pushOnly && !github.available) {
    failed(whyNoGitHub(github));
    return null;
  }
  return modal(FORM_DIALOG, dialogHtml(view), (dialog, close) => {
    const list = { all: false, filter: '' };
    const redrawList = () => {
      find(dialog, `[${LIST}]`).innerHTML = listHtml(view.commits, list);
      if (list.all) field(dialog, `[name=${FIELD.filter}]`).focus();
    };
    dialog.addEventListener('click', e => {
      const at = /** @type {HTMLElement} */ (e.target);
      if (at.closest(`[${SHOW.all}], [${SHOW.fewer}]`)) {
        list.all = !!at.closest(`[${SHOW.all}]`);
        redrawList();
      }
    });
    dialog.addEventListener('input', e => {
      const input = /** @type {HTMLInputElement} */ (e.target);
      if (input.name !== FIELD.filter) return;
      list.filter = input.value;
      const at = input.selectionStart;
      redrawList();
      field(dialog, `[name=${FIELD.filter}]`).setSelectionRange(at, at);
    });
    dialog.addEventListener('change', e => {
      if (/** @type {HTMLInputElement} */ (e.target).name === FIELD.into && !asItIs) return void retarget(dialog, wt, publish, pushOnly);
      showWay(dialog, pushOnly);
    });
    const submit = submitter(dialog, close, { wt, publish, pushOnly, asItIs, doc });
    return { submit };
  });
}

/** The way picked; none when the branch goes as it is. @param {HTMLElement} dialog */
const wayOf = dialog => /** @type {HTMLInputElement | null} */ (dialog.querySelector(`[name=${FIELD.way}]:checked`))?.value ?? null;

/**
 * The way picked, marked; the button says what it does, and what only a request has shows only for one.
 * @param {HTMLElement} dialog
 * @param {boolean} pushOnly
 */
function showWay(dialog, pushOnly) {
  const way = wayOf(dialog);
  for (const row of dialog.querySelectorAll('.wt-req-ways .cv-route')) row.classList.toggle('on', !!row.querySelector('input')?.checked);
  for (const part of /** @type {NodeListOf<HTMLElement>} */ (dialog.querySelectorAll(`[${REQUEST_ONLY}]`))) part.hidden = way === PUBLISH.mergeHere;
  find(dialog, '[data-ok]').textContent = requestButton(way, pushOnly);
}

/**
 * Another target picked: what pushing would publish onto it, counted again, and the ways out with it. Until that's
 * known, Push waits.
 * @param {HTMLElement} dialog
 * @param {Worktree} wt
 * @param {import('./worktreerequestrules.js').Publish & { head: string }} publish changed in place
 * @param {boolean} pushOnly
 */
async function retarget(dialog, wt, publish, pushOnly) {
  const ok = /** @type {HTMLButtonElement} */ (find(dialog, '[data-ok]'));
  const into = field(dialog, `[name=${FIELD.into}]`).value.trim();
  // Another picked meanwhile: only the last target's count counts.
  const asked = (lookups.get(dialog) ?? 0) + 1;
  lookups.set(dialog, asked);
  ok.disabled = true;
  try {
    const { total } = await commitsOf(wt, `origin/${into}`);
    if (lookups.get(dialog) !== asked) return;
    Object.assign(publish, { into, total });
    find(dialog, `[${WAYS}]`).innerHTML = waysHtml(publishChoices(publish, pushOnly), publishWarning(publish, pushOnly));
    showWay(dialog, pushOnly);
    ok.disabled = false;
  } catch (e) {
    if (lookups.get(dialog) === asked) showError(find(dialog, '[data-error]'), `${into} isn’t on origin. ${/** @type {Error} */ (e).message}`);
  }
}

/** Whether another target or way can be picked. @param {HTMLElement} dialog @param {boolean} locked */
function lockWays(dialog, locked) {
  for (const input of dialog.querySelectorAll(`[name=${FIELD.into}], [name=${FIELD.into}] + .dropdown, [name=${FIELD.way}]`)) /** @type {HTMLInputElement} */ (input).disabled = locked;
}

/**
 * What Push (and open) does: the ways out first, then the push, then the request, each a step in the dialog.
 * @param {HTMLElement} dialog
 * @param {(result: string | null) => void} close
 * @param {{ wt: Worktree, publish: import('./worktreerequestrules.js').Publish & { head: string }, pushOnly: boolean, asItIs: boolean, doc: Document }} at
 *   asItIs: the branch goes as it is (origin has its base, or nothing yet)
 */
function submitter(dialog, close, { wt, publish, pushOnly, asItIs, doc }) {
  // Pushed once already: trying again after the request failed only opens it.
  let pushed = false;
  const ok = /** @type {HTMLButtonElement} */ (find(dialog, '[data-ok]'));
  const steps = find(dialog, '.wt-req-steps');
  const value = (/** @type {string} */ name) => field(dialog, `[name=${name}]`)?.value.trim() ?? '';
  const step = (/** @type {string} */ text) => {
    steps.hidden = false;
    steps.insertAdjacentHTML('beforeend', `<div>✓ ${escapeHtml(text)}</div>`);
  };
  return async () => {
    if (ok.disabled) return;
    const way = asItIs ? PUBLISH.withBase : wayOf(dialog) ?? PUBLISH.only;
    if (way === PUBLISH.mergeHere) return close(REQUEST_RESULT.mergeHere);
    const into = pushOnly ? publish.into : value(FIELD.into);
    if (!pushOnly && (!into || !value(FIELD.title))) return field(dialog, `[name=${into ? FIELD.title : FIELD.into}]`).focus();
    ok.disabled = true;
    // What's being pushed, and where, stays as it is: another way picked meanwhile would show what isn't done.
    lockWays(dialog, true);
    publishing.add(wt.path);
    try {
      if (!pushed) {
        await push(wt, way, { ...publish, into });
        pushed = true;
        step(pushedStep(way === PUBLISH.only ? publish.agentCommits : publish.total));
      }
      if (pushOnly) {
        showToast({ text: `Pushed ${wt.branch} to origin` }, doc);
        return void close(REQUEST_RESULT.done);
      }
      const created = await askGitHub(PAGE.githubPrCreate, {
        root: wt.path, base: into, head: wt.branch, title: value(FIELD.title), body: /** @type {HTMLTextAreaElement} */ (find(dialog, `[name=${FIELD.body}]`)).value,
        draft: /** @type {HTMLInputElement} */ (find(dialog, `[name=${FIELD.draft}]`)).checked,
      });
      step(openedStep(created.number));
      showToast({ text: openedStep(created.number), action: { label: 'Open on GitHub', run: () => send(PAGE.openUrl, { url: created.url }) } }, doc);
      close(REQUEST_RESULT.done);
    } catch (e) {
      showError(find(dialog, '[data-error]'), /** @type {Error} */ (e).message);
      ok.disabled = false;
      // Pushed already: they stay as they went for the request, tried again.
      lockWays(dialog, pushed);
    } finally {
      publishing.delete(wt.path);
    }
  };
}

/**
 * The push the way picked asks for: only the agent's commits onto origin's target, or the branch as it is.
 * @param {Worktree} wt
 * @param {string} way
 * @param {import('./worktreerequestrules.js').Publish & { head: string }} publish
 */
async function push(wt, way, publish) {
  if (way !== PUBLISH.only) return void await askOn(null, PAGE.gitviewPush, { root: wt.path });
  const pushed = await request(PAGE.worktreePushOnto, { repo: wt.repo, branch: wt.branch, from: publish.base, onto: publish.into, head: publish.head });
  if (!pushed.ok) throw new Error(pushed.message);
}
