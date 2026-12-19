// @ts-check
// A GitHub issue named in a prompt, as gitissue: in the Chat view's box puts it in: its number and address, so the
// agent reads it with gh itself. Pure, so the tests can load it on its own.

/** The word in the Chat view's box that offers the repository's open issues: at the box's start or after a space, then what's typed. */
export const ISSUE_WORD = /(^|\s)gitissue *:(\S*)$/i;

/** @param {{ number: number, url: string }} issue */
export const issueMentionOf = issue => `GitHub issue #${issue.number} (${issue.url})`;

/**
 * An issue as the picker lists it: its number and title (what's typed after gitissue: narrows by both), who opened
 * it, and its labels to filter by.
 * @param {import('./github.js').IssueRow} issue
 * @returns {import('./mentionpicker.js').Choice}
 */
export const issueChoice = issue => ({
  text: `#${issue.number} ${issue.title}`,
  detail: issue.author,
  value: issueMentionOf(issue),
  tags: issue.labels.map(l => l.name),
});
