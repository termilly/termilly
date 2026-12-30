// @ts-check
// GitHub's web addresses by what they lead to: a commit, a branch, a pull request or an issue has a short name, so a
// link can say "PR #12" in place of its whole address. Pure, no imports, so the rules and the tests load it on its own.

const HOSTS = Object.freeze(['github.com', 'www.github.com']);
/** So many of a commit's characters name it, as git's short ones. */
const SHORT_COMMIT = 7;

/**
 * What a page of a repository is called, by the address after /owner/name/; the first that matches. A pull request's
 * own pages (its files, a comment) are still that pull request.
 * @type {readonly { page: RegExp, name: (part: string) => string }[]}
 */
const PAGES = Object.freeze([
  { page: /^(?:pull\/\d+\/)?commits?\/([\da-f]{7,40})$/i, name: commit => commit.slice(0, SHORT_COMMIT) },
  { page: /^pull\/(\d+)(?:\/|$)/, name: number => `PR #${number}` },
  { page: /^issues\/(\d+)$/, name: number => `Issue #${number}` },
  // A branch's files, its history, and the page git push offers for a pull request from it.
  { page: /^(?:tree|commits|pull\/new)\/(.+)$/, name: branch => branch },
]);

/** @param {string} address */
export const isGitHub = address => URL.canParse(address) && HOSTS.includes(new URL(address).hostname);

/** @param {string} text with %23 and the like */
function decoded(text) {
  try { return decodeURIComponent(text); } catch { return text; } // a "%" of its own
}

/**
 * The short name of a commit, branch, pull request or issue on GitHub; null for any other address.
 * @param {string} address
 * @returns {string | null}
 */
export function gitHubName(address) {
  if (!isGitHub(address)) return null;
  const page = new URL(address).pathname.split('/').filter(Boolean).slice(2).join('/');
  for (const { page: pattern, name } of PAGES) {
    const part = pattern.exec(page)?.[1];
    if (part) return name(decoded(part));
  }
  return null;
}
