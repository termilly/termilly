// @ts-check
// The branches, pull requests and issues a chat's text names, as links: "PR #12", "#12", `main`, feature/a. A name is a
// branch only when the repository has it, so other words with a slash stay text; one without a slash (main) counts only
// as code. A branch opens in the Git window, one on GitHub there too (its arrow asks). Pure: js/gitnames.js asks which branches there are.

import { CODE, WEB_TITLE, codeBlocks } from './chatlinktext.js';

/** @typedef {import('./chatlinktext.js').TextLink} TextLink */
/** web: the repository's page on GitHub, null elsewhere; pushed: origin's branches. @typedef {{ web: string | null, local: string[], pushed: string[] }} GitNames */

const ORIGIN = 'origin/';
const HEADS_REF = 'refs/heads/';
const ORIGIN_REF = 'refs/remotes/origin/';
const BRANCH_TITLE = 'Click to open it in the Git window';
/** "#12", with the word that says what it is; not an "[Image #1]", an address's section or a colour of six digits. */
const NUMBER = /(?<![\p{L}\p{N}_&#]|\]\(|\bimage )(?:\b(PR|pull request|issue) #([1-9]\d{0,8})|#([1-9]\d{0,4}))(?![\p{L}\p{N}_])/giu;
const ISSUE = 'issue';
/** The part of a GitHub address before a number. */
const NUMBER_PAGE = Object.freeze({ issue: 'issues', pullRequest: 'pull' });
/** Words joined by slashes, as branches are named. */
const SLASHED = /(?<![\p{L}\p{N}_./\\@:#-])[\p{L}\p{N}_][\p{L}\p{N}_.#+-]*(?:\/[\p{L}\p{N}_.#+-]+)+(?![\p{L}\p{N}_.#+/\\-])/gu;
const SENTENCE_END = /(?<![.+-])[.+-]+$/;

/** Whether a text may name any, so git needn't be asked about the others. @param {string} text */
export const mayMention = text => /[#/`]/.test(text);

/** @typedef {{ start: number, end: number }} Range */
/** @param {Range} a @param {Range} b */
const overlap = (a, b) => a.start < b.end && a.end > b.start;

/**
 * GitHub sends an issue's address on to the pull request when the number is one's.
 * @param {string} text
 * @param {string} web
 * @returns {TextLink[]}
 */
function numbersIn(text, web) {
  // In code, "#333" is a colour more often than an issue.
  const code = [...codeBlocks(text), ...[...text.matchAll(CODE)].map(m => ({ start: m.index, end: m.index + m[0].length }))];
  return [...text.matchAll(NUMBER)].map(m => {
    const kind = m[1] && m[1].toLowerCase() !== ISSUE ? NUMBER_PAGE.pullRequest : NUMBER_PAGE.issue;
    return webLink({ start: m.index, end: m.index + m[0].length }, m[0], `${web}/${kind}/${m[2] ?? m[3]}`);
  }).filter(link => !code.some(c => overlap(c, link)));
}

/** @param {Range} at @param {string} name @param {string} address @returns {TextLink} */
const webLink = ({ start, end }, name, address) => ({ start, end, text: address, name, web: true, title: `${address}\n${WEB_TITLE}` });

/**
 * @param {string} text
 * @returns {{ start: number, name: string }[]} what may be a branch's name, longest first: code that is nothing else, or words with a slash
 */
function candidates(text) {
  const code = [...text.matchAll(CODE)].map(m => ({ start: m.index + 1, name: m[0].slice(1, -1) }));
  return [...code, ...[...text.matchAll(SLASHED)].flatMap(m => [m[0], m[0].replace(SENTENCE_END, '')].map(name => ({ start: m.index, name })))];
}

/** A branch's ref on origin. @param {string} ref */
export const originRef = ref => (ref.startsWith(HEADS_REF) ? ORIGIN_REF + ref.slice(HEADS_REF.length) : ref);

/**
 * A branch's page on GitHub; null while origin doesn't have it.
 * @param {string} ref
 * @param {GitNames | null} names
 */
export function branchPage(ref, names) {
  const name = originRef(ref).slice(ORIGIN_REF.length);
  return names?.web && names.pushed.includes(name) ? `${names.web}/tree/${name.split('/').map(encodeURIComponent).join('/')}` : null;
}

/**
 * The mentions in a text, none twice.
 * @param {string} text
 * @param {GitNames | null} names
 * @returns {TextLink[]}
 */
export function gitMentions(text, names) {
  if (!names) return [];
  const { web } = names, local = new Set(names.local), pushed = new Set(names.pushed);
  /** @type {TextLink[]} */
  const found = web ? numbersIn(text, web) : [];
  for (const { start, name } of candidates(text)) {
    const at = { start, end: start + name.length };
    const onOrigin = name.startsWith(ORIGIN) && !local.has(name) ? name.slice(ORIGIN.length) : name;
    const isPushed = pushed.has(onOrigin);
    if ((!isPushed && !local.has(name)) || found.some(f => overlap(f, at))) continue;
    const ref = local.has(name) ? HEADS_REF + name : ORIGIN_REF + onOrigin;
    // Copy link copies its page on GitHub while it has one.
    found.push({ ...at, text: branchPage(ref, names) ?? name, name, branch: { ref, onGitHub: !!web }, title: `${name}\n${BRANCH_TITLE}` });
  }
  return found;
}
