// @ts-check
// A run's Activity: what members, you and Termilly said to each other, each line with its time. These are the lines under
// the Summary (Map and Line have their own, js/teamactivitylines.js), where it's a bar folded to one line until you open it, with
// filters (research/mockups/team-finish, 08A).

import { escapeHtml, ICONS } from './ui.js';
import { TEAM_PARTY, TEAM_MESSAGE, TEAM_ROLE } from './constants.js';
import { nameOf, iconHtml } from './teamviews.js';
import { activityAcceptHtml } from './teamaccept.js';

/** How many of the run's messages Activity lists. */
const ACTIVITY_SHOWN = 60;
/** What Activity under the Summary shows: everything, what you were asked and said, reviews, or Termilly's own lines. */
export const ACT_FILTER = Object.freeze({ all: 'all', you: 'you', reviews: 'reviews', termilly: 'termilly' });
/** Clicks in Activity under the Summary: fold or open it, pick a filter. */
export const ACT_CLICK = Object.freeze({ fold: 'summaryActivityFold', filter: 'summaryActivityFilter' });
/** @type {Readonly<Record<string, string>>} */
const FILTER_WORD = Object.freeze({ [ACT_FILTER.all]: 'All', [ACT_FILTER.you]: 'You', [ACT_FILTER.reviews]: 'Reviews', [ACT_FILTER.termilly]: 'Termilly' });
/** @type {readonly string[]} A review's own messages; the rest of the review is what goes to or from the Reviewer. */
const REVIEW_KINDS = [TEAM_MESSAGE.review, TEAM_MESSAGE.sendBack];
export const NOTHING = '<div class="tm-act-none">Nothing yet</div>';

/** A time as the clock shows it here. @param {string} at */
export const timeOf = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * A run's last messages as Activity's lines, the newest last.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').TeamMessage[]} messages
 */
const activityLinesHtml = (run, messages) => messages.slice(-ACTIVITY_SHOWN).map(m => `<div class="tm-act${m.to === TEAM_PARTY.you ? ' you' : ''}"><time>${timeOf(m.at)}</time>
    <span><b>${escapeHtml(nameOf(run, m.from))}</b> to ${escapeHtml(nameOf(run, m.to))}: ${escapeHtml(m.text)}${activityAcceptHtml(run, m)}</span></div>`).join('') || NOTHING;

/**
 * Whether a message is one a filter keeps.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {import('./teamstate.js').TeamMessage} m
 * @param {string} filter
 */
function keeps(run, m, filter) {
  const reviewer = run.members.filter(x => x.role === TEAM_ROLE.reviewer).map(x => x.id);
  switch (filter) {
    case ACT_FILTER.you: return m.from === TEAM_PARTY.you || m.to === TEAM_PARTY.you;
    case ACT_FILTER.reviews: return REVIEW_KINDS.includes(m.kind) || reviewer.includes(m.from) || reviewer.includes(m.to);
    case ACT_FILTER.termilly: return m.from === TEAM_PARTY.termilly;
    default: return true;
  }
}

/**
 * Activity at the Summary's end: folded, one line (how many messages, from when to when); open, the filters and the lines.
 * @param {import('./teamstate.js').TeamRun} run
 * @param {{ folded: boolean, filter: string }} state
 */
export function summaryActivityHtml(run, { folded, filter }) {
  const all = run.messages;
  const span = all.length ? `${all.length} message${all.length === 1 ? '' : 's'}, ${timeOf(all[0].at)} to ${timeOf(all[all.length - 1].at)}` : 'Nothing yet';
  const head = `<button class="tm-sum-act-head" data-tm="${ACT_CLICK.fold}" aria-expanded="${!folded}">${iconHtml(ICONS.chevronDown)}<b class="page-cap">Activity</b><span>${span}</span></button>`;
  if (folded) return `<section class="tm-sum-act folded">${head}</section>`;
  const chips = Object.values(ACT_FILTER).map(f => `<button class="tm-act-fil${f === filter ? ' on' : ''}" data-tm="${ACT_CLICK.filter}" data-filter="${f}">${FILTER_WORD[f]} <i>${all.filter(m => keeps(run, m, f)).length}</i></button>`).join('');
  return `<section class="tm-sum-act"><div class="tm-sum-act-bar">${head}<span class="tm-act-fils">${chips}</span></div>
    <div class="tm-acts">${activityLinesHtml(run, all.filter(m => keeps(run, m, filter)))}</div></section>`;
}
