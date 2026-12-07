// @ts-check
// What the team run's start page (js/teamstart.js) adds to a goal besides words: the Add menu's entries, a Markdown file's
// chip, and the line that names the team.

import { escapeHtml, ICONS } from './ui.js';
import { SEPARATOR } from './popups.js';
import { iconHtml, TEAM_AGENT_LOOK, TEAM_ICON } from './teamviews.js';
import { TEAM_AGENT } from './constants.js';

/** What the Add menu can add; each has a handler in addMenuItems. */
export const ADD_KIND = Object.freeze({ file: 'file', todo: 'todo', issues: 'issues', saved: 'saved' });
/** Where a file chip's click goes in the start page's click handler (the data-kind of a chip). */
export const FILE_CHIP_KIND = 'files';
/** Said beside a way in that isn't built yet. */
const LATER = 'Later';
/** The extensions of the files a goal can be made from. */
const MARKDOWN = /\.(md|markdown)$/i;

/**
 * The Add menu's entries: what each opens, then Jira and Linear, which are not built yet.
 * @param {Record<string, () => void>} handlers by ADD_KIND
 * @returns {import('./popups.js').MenuEntry[]}
 */
export function addMenuItems(handlers) {
  const live = (/** @type {string} */ label, /** @type {string} */ icon, /** @type {string} */ kind) => ({ label, icon, action: handlers[kind] });
  const later = (/** @type {string} */ label) => ({ label, icon: ICONS.link, hint: LATER, disabled: true });
  return [
    live('A Markdown file', ICONS.markdown, ADD_KIND.file),
    live('To do task', ICONS.todo, ADD_KIND.todo),
    live('GitHub issue', ICONS.git, ADD_KIND.issues),
    live('Saved goal', ICONS.star, ADD_KIND.saved),
    SEPARATOR,
    later('Jira'),
    later('Linear'),
  ];
}

/** @param {string} path */
const slashes = path => path.split('\\').join('/');

/**
 * A path as the folder sees it: from the folder with /, or whole when it's somewhere else.
 * @param {string} folder
 * @param {string} path
 */
export function relativeTo(folder, path) {
  const whole = slashes(path);
  const root = `${slashes(folder).replace(/\/+$/, '')}/`;
  return folder && whole.toLowerCase().startsWith(root.toLowerCase()) ? whole.slice(root.length) : whole;
}

/** "42 lines"; nothing before the host has counted them. @param {number | undefined} lines */
export const linesWord = lines => (lines === undefined ? '' : `${lines} ${lines === 1 ? 'line' : 'lines'}`);

/**
 * A Markdown file as a chip over the goal.
 * @param {string} path
 * @param {string} folder
 * @param {number | undefined} lines
 */
export function fileChipHtml(path, folder, lines) {
  const count = linesWord(lines);
  return `<button class="tm-goal-chip" data-tm-start="unpick" data-kind="${FILE_CHIP_KIND}" data-id="${escapeHtml(path)}" title="Take it out">${iconHtml(ICONS.markdown)}<span>${escapeHtml(relativeTo(folder, path))}</span>${count ? `<span class="tm-chip-sub">${count}</span>` : ''}${iconHtml(ICONS.close)}</button>`;
}

/** Whether a file name is a Markdown file's. @param {string} name */
export const isMarkdown = name => MARKDOWN.test(name);

/** The Markdown files among dropped paths, each once. @param {string[]} paths */
export const markdownOnly = paths => [...new Set(paths.filter(isMarkdown))];

/**
 * A saved goal's issues, as the page holds them before GitHub has answered: it keeps owner/repo#number, and the page needs
 * the numbers (the title comes when the issue has been read).
 * @param {string[]} refs
 * @returns {import('./github.js').IssueRow[]}
 */
export const issueStubs = refs => refs.map(ref => ({ number: Number(ref.split('#').pop()), title: '', state: '', labels: [], author: '', createdAt: '', updatedAt: '', comments: 0, url: '' })).filter(issue => issue.number > 0);

/**
 * What a saved goal fills the start page with.
 * @param {import('./savedgoals.js').SavedGoal} goal
 * @returns {import('./teamstartform.js').StartFill}
 */
export const savedFill = goal => ({
  goal: goal.goal, team: goal.teamId, folder: goal.folder, branch: goal.branch, check: goal.check, files: goal.files, tasks: goal.tasks, issues: issueStubs(goal.issues),
});

const ROLE_WORD = (/** @type {string} */ role) => role[0].toUpperCase() + role.slice(1);

/**
 * The line under the goal's bar: the team and who is in it, as "Full team: Orchestrator, 2 builders, Reviewer (Codex)".
 * @param {import('./teamstate.js').TeamDefinition | undefined} team
 */
export function teamLineHtml(team) {
  if (!team) return '';
  /** @type {Map<string, import('./teamstate.js').TeamMemberSpec[]>} */
  const byRole = new Map();
  for (const member of team.members ?? []) {
    const key = member.specialist?.name ?? member.role;
    byRole.set(key, [...(byRole.get(key) ?? []), member]);
  }
  const parts = [...byRole].map(([role, members]) => {
    const word = members.length > 1 ? `${members.length} ${role}s` : members[0].specialist?.name ?? ROLE_WORD(role);
    const other = members.length === 1 && members[0].agent !== TEAM_AGENT.claude ? /** @type {Record<string, { name: string }>} */ (TEAM_AGENT_LOOK)[members[0].agent]?.name : '';
    return other ? `${word} (${other})` : word;
  });
  return `<div class="tm-team-line">${iconHtml(TEAM_ICON)}${escapeHtml(`${team.name}: ${parts.join(', ')}`)}</div>`;
}
