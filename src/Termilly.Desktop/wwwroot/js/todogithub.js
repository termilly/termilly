// @ts-check
// The GitHub issues and pull requests a To do task names, as cards on its page: the title, whether it's open, and how many
// comments it has. The host asks GitHub through the user's own GitHub CLI (Features/TodoLinks.cs); without it, or without an
// answer, the address is only a link.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { GITHUB_LINK_STATE } from './constants.js';
import { findWebLinks } from './webaddress.js';
import { escapeHtml } from './ui.js';
import { LINK } from './todotext.js';

/** An issue's or pull request's address, and its number. */
const ISSUE_ADDRESS = /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/(?:issues|pull)\/(\d+)(?=$|[/?#])/;
/** How long an answer stands before the page asks again. */
const KNOWN_FOR_MS = 300_000;
/** The most cards under one description. */
const MAX_CARDS = 6;

/** @type {Readonly<Record<string, string>>} */
const STATE_NAME = Object.freeze({
  [GITHUB_LINK_STATE.open]: 'Open', [GITHUB_LINK_STATE.draft]: 'Draft', [GITHUB_LINK_STATE.closed]: 'Closed', [GITHUB_LINK_STATE.merged]: 'Merged',
});

/** @typedef {{ title: string, state: string, comments: number }} LinkInfo */
/** @type {Map<string, { at: number, info: LinkInfo | null }>} by address */
const known = new Map();

/**
 * The issues and pull requests a text names, each once.
 * @param {string} text
 * @returns {{ url: string, number: string }[]}
 */
export function issuesIn(text) {
  /** @type {Map<string, string>} */
  const found = new Map();
  for (const { text: address } of findWebLinks(text)) {
    const match = ISSUE_ADDRESS.exec(address);
    if (match) found.set(match[0], match[1]);
  }
  return [...found].slice(0, MAX_CARDS).map(([url, number]) => ({ url, number }));
}

/**
 * What GitHub said about an address, as far as is known; it's asked again after a while.
 * @param {string} url
 * @param {() => void} redraw
 */
function infoOf(url, redraw) {
  const have = known.get(url);
  if (have && Date.now() - have.at < KNOWN_FOR_MS) return have.info;
  known.set(url, { at: Date.now(), info: have?.info ?? null });
  request(PAGE.todoLinkInfo, { url }).then(answer => {
    if (!answer.title) return;
    known.set(url, { at: Date.now(), info: { title: answer.title, state: answer.state ?? GITHUB_LINK_STATE.open, comments: answer.comments ?? 0 } });
    redraw();
  });
  return have?.info ?? null;
}

/**
 * A card for an issue or pull request.
 * @param {{ url: string, number: string }} issue
 * @param {LinkInfo} info
 */
export function issueCardHtml({ url, number }, { title, state, comments }) {
  const said = [`#${number}`, STATE_NAME[state], comments ? `${comments} comment${comments === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="td-issue-card td-link" data-link="${LINK.web}" data-to="${escapeHtml(url)}" title="Open on GitHub"><span class="td-issue-dot ${escapeHtml(state)}"></span><span><b>${escapeHtml(title)}</b><small>${said}</small></span></button>`;
}

/**
 * The cards of the issues and pull requests a text names, those GitHub has answered for.
 * @param {string} text
 * @param {() => void} redraw once another answer comes
 */
export const issueCardsHtml = (text, redraw) => issuesIn(text).map(issue => {
  const info = infoOf(issue.url, redraw);
  return info ? issueCardHtml(issue, info) : '';
}).join('');
