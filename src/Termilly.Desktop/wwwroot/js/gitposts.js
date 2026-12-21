// @ts-check
// A post in the Git window's GitHub threads (js/gitissueview.js, js/gitpullview.js): an issue's or a pull request's text, a
// comment or a review, with who wrote it and when over what they wrote.

import { escapeHtml } from './ui.js';
import { markdownHtml } from './markdown.js';

/** What GitHub calls an account that was deleted. */
export const DELETED_ACCOUNT = 'ghost';
/** A person's colour: a hue from their name, so the same person looks the same everywhere. */
const HUE_TURN = 360;
const HUE_STEP = 47;

/** @param {string} name */
function hueOf(name) {
  let hue = 0;
  for (const c of name) hue = (hue * HUE_STEP + /** @type {number} */ (c.codePointAt(0))) % HUE_TURN;
  return hue;
}

/**
 * `badge` stands at the head's right. A post without a body says so, unless `bare` (an approval needs no words).
 * @param {{ author: string, when: string, body: string, badge?: string, bare?: boolean }} post
 */
export function postHtml({ author, when, body, badge = '', bare = false }) {
  const name = author || DELETED_ACCOUNT;
  const text = body.trim() ? markdownHtml(body) : bare ? '' : '<p class="gh-none">No description.</p>';
  return `<article class="gh-post"><div class="gh-post-head">`
    + `<span class="gh-avatar" style="--hue: ${hueOf(name)}">${escapeHtml(name.slice(0, 1).toUpperCase())}</span>`
    + `<b>${escapeHtml(name)}</b><span class="gh-when">${escapeHtml(when)}</span>${badge ? `<span class="gh-badge">${escapeHtml(badge)}</span>` : ''}</div>`
    + `${text ? `<div class="gh-md">${text}</div>` : ''}</article>`;
}
