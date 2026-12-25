// @ts-check
// Implement's plan: which agent does a task's work, which agents review it, for how many rounds at most, and whether it runs in
// a terminal or silently. Also what each agent is asked in a review, and how a reviewer's reply is read. Nothing here touches
// the page or the store, so it can be tested alone (tests/js/todoplan.test.mjs).

import { AGENTS, agentKind } from './agentkinds.js';

/** How a To do task gets started, by Implement or dropped on an agent's terminal: in Implement's window, or by a prompt alone. */
export const IMPLEMENT_WITH = Object.freeze({ window: 'window', prompt: 'prompt' });
/** How Implement runs. */
export const RUN = Object.freeze({ terminal: 'terminal', silent: 'silent' });
/** What each way of running is called, in the order they're offered. */
export const RUN_NAMES = Object.freeze([[RUN.terminal, 'In a new terminal'], [RUN.silent, 'Silent']]);
/** What a task's agents are at, while it's In progress. */
export const STAGE = Object.freeze({ working: 'working', checking: 'checking', reviewing: 'reviewing', fixing: 'fixing' });
/** What the agent may do without asking. */
export const ALLOW = Object.freeze({ ask: 'ask', edits: 'edits', all: 'all' });
/** What becomes of the changes once the work is through. */
export const FINISH = Object.freeze({ leave: 'leave', commit: 'commit', pr: 'pr' });
/** What of a task its agent gets besides its text: its steps (for a step, the whole task; for an issue, its comments), and its files. */
export const GETS = Object.freeze({ more: 'more', files: 'files' });
/** The rounds a review may take: each is one review, and the fixes it asks for. */
export const ROUNDS = Object.freeze({ min: 1, max: 5, usual: 3 });

/**
 * @typedef {{ by: string, reviewers: string[], rounds: number, run: string } & PlanMore} ImplementPlan by and reviewers: agents
 *   (AGENT_KIND); run: one of RUN; the rest is what Implement's window adds
 * @typedef {{ kind: string, agrees: boolean, count: number | null, text: string, focus?: string }} AgentReview what a reviewer said:
 *   count is how many findings it named, null when it didn't say; focus: what it was to look at first
 */

/** The agents Implement can start on a task, in the order they're offered. */
export const KNOWN_AGENTS = Object.freeze(Object.keys(AGENTS).filter(kind => AGENTS[kind].takesPrompt));

/**
 * A plan that can run with the agents there are: the saved one where it still fits, else the first agent, nobody reviewing,
 * in a new terminal. A reviewer is always another agent than the one doing the work, and one that's installed.
 * @param {Partial<ImplementPlan> | null | undefined} saved
 * @param {readonly string[]} installed the agents installed where it runs
 * @returns {ImplementPlan}
 */
export function fitPlan(saved, installed) {
  const by = saved?.by && installed.includes(saved.by) ? saved.by : installed[0] ?? KNOWN_AGENTS[0];
  const reviewers = [...new Set(saved?.reviewers ?? [])].filter(kind => kind !== by && installed.includes(kind) && agentKind(kind).unattended);
  const rounds = Math.min(ROUNDS.max, Math.max(ROUNDS.min, Math.round(Number(saved?.rounds) || ROUNDS.usual)));
  return { by, reviewers, rounds, run: saved?.run === RUN.silent && agentKind(by).unattended ? RUN.silent : RUN.terminal };
}

/**
 * A plan's reviewers in full: as Implement's window named them, else one of each agent with its own model.
 * @param {ImplementPlan} plan
 * @returns {PlanReviewer[]}
 */
export const crewOf = plan => plan.crew ?? plan.reviewers.map(agent => ({ agent, model: '', effort: '' }));

/**
 * Whether the changes are to be committed, with a pull request or without.
 * @param {ImplementPlan} plan
 */
export const commits = plan => plan.finish === FINISH.commit || plan.finish === FINISH.pr;

/**
 * Whether anything follows the work before it's the user's: a check, reviewers, a commit.
 * @param {ImplementPlan} plan
 */
export const goesOn = plan => crewOf(plan).length > 0 || !!plan.check || commits(plan);

/**
 * The agents that can review another's work: every installed one that can run out of sight, but the one doing it. Empty with one agent installed.
 * @param {string} by
 * @param {readonly string[]} installed
 */
export const reviewersFor = (by, installed) => installed.filter(kind => kind !== by && agentKind(kind).unattended);

/**
 * Names as a sentence has them: "Codex", "Codex and Claude Code", "A, B and C".
 * @param {readonly string[]} kinds
 */
export function namesOf(kinds) {
  const names = [...new Set(kinds)].map(kind => agentKind(kind).name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
}

/**
 * A plan in a few words, for a tooltip: "Claude Code, reviewed by Codex, silently".
 * @param {ImplementPlan} plan
 */
export const planWords = plan => `${agentKind(plan.by).name}, ${planHow(plan)}`;

/**
 * How a plan runs, its agent left out: "reviewed by Codex, silently".
 * @param {ImplementPlan} plan
 */
export const planHow = plan => [
  plan.reviewers.length ? `reviewed by ${namesOf(plan.reviewers)}` : '',
  plan.run === RUN.silent ? 'silently' : 'in a new terminal',
].filter(Boolean).join(', ');

/** Whether more than one agent is named by a plan's reviewers. @param {ImplementPlan} plan */
const severalOf = plan => new Set(plan.reviewers).size > 1;

/**
 * What a task's row says while its agents work: who has it now, and who's next.
 * @param {ImplementPlan} plan
 * @param {TodoTask['stage'] | null} stage
 */
export function stageWords(plan, stage) {
  const by = agentKind(plan.by).name;
  const reviewers = namesOf(plan.reviewers);
  const round = stage && plan.rounds > 1 ? `, round ${stage.round} of ${plan.rounds}` : '';
  if (stage?.what === STAGE.reviewing) return { kind: plan.reviewers[0], text: `${reviewers} ${severalOf(plan) ? 'are' : 'is'} reviewing${round}` };
  if (stage?.what === STAGE.checking) return { kind: plan.by, text: `Running the check: ${plan.check ?? ''}` };
  if (stage?.what === STAGE.fixing && stage.check) return { kind: plan.by, text: `${by} is fixing what the check found` };
  if (stage?.what === STAGE.fixing) {
    const found = stage.count ? `${stage.count} ${stage.count === 1 ? 'finding' : 'findings'} from ${reviewers}` : `what ${reviewers} found`;
    return { kind: plan.by, text: `${by} is fixing ${found}${round}` };
  }
  return { kind: plan.by, text: `${by} is working${reviewers ? `. ${reviewers} ${severalOf(plan) ? 'review' : 'reviews'} next` : ''}` };
}

/** The last line a reviewer's reply ends with. */
const VERDICT = Object.freeze({ agree: 'VERDICT: AGREE', findings: 'VERDICT: FINDINGS' });
const VERDICT_LINE = /^\W*VERDICT:\s*(AGREE|FINDINGS)\b\W*(\d+)?.*$/im;
/** A finding in a reply: a numbered or bulleted line. */
const FINDING_LINE = /^\s*(?:\d+[.)]|[-*•])\s+\S/gm;

/** @param {string} text */
const oneLine = text => text.replace(/\s+/g, ' ').trim();
/** The most of an agent's reply another agent is given. */
const MAX_QUOTED = 4000;
/** @param {string} text */
const quoted = text => (text.length > MAX_QUOTED ? `${text.slice(0, MAX_QUOTED)} (cut short)` : text).trim();
/** How every review ends: its verdict, on a line of its own. */
export const VERDICT_ASK = ` End your reply with one last line, exactly '${VERDICT.agree}' when nothing has to change, or '${VERDICT.findings} N' with the number of findings when something does.`;

/**
 * What a reviewer is asked: to check the work on a task without changing anything, and to end with its verdict.
 * @param {string} task the task's text (and step, when it was one)
 * @param {string} by the agent that did the work, by name
 * @param {string} reply what that agent said it did
 * @param {AgentReview[]} [before] what this review's earlier round found, when it's a later one
 * @param {string} [focus] what this reviewer looks at first; all of it when empty
 * @param {string} [rules] what this reviewer was told to do as the team member it is
 */
export function reviewPrompt(task, by, reply, before = [], focus = '', rules = '') {
  const earlier = before.length ? ` In the round before, the review found this, which ${by} says it fixed: ${quoted(before.map(r => r.text).join(' '))}` : '';
  return `Review work another agent (${by}) just did in this folder on this task: '${oneLine(task)}'. ${by} says: ${quoted(reply) || '(nothing)'}${earlier}`
    + ' Look at what changed (git status and git diff, when this is a git repository) and read the files it touched. Check that the task is done and done right: bugs, things left out, things broken.'
    + (focus ? ` Look first at this: ${focus.toLowerCase()}.` : '')
    + (rules.trim() ? ` Your standing instructions: ${oneLine(rules)}` : '')
    + ' Do not change, create or delete any file, and do not wait for answers. Reply with your findings as a numbered list, most important first, each with its file; leave out matters of taste.'
    + VERDICT_ASK;
}

/**
 * What a reviewer is asked about an answer: another agent was asked something here (a schedule's prompt that only reads), and
 * its answer is checked against the files, without changing anything.
 * @param {string} question what the agent was asked
 * @param {string} by the agent that answered, by name
 * @param {string} answer its answer
 * @param {AgentReview[]} [before] what the round before found, when it's a later one
 */
export function answerReviewPrompt(question, by, answer, before = []) {
  const earlier = before.length ? ` In the round before, the review found this, which ${by} says it corrected: ${quoted(before.map(r => r.text).join(' '))}` : '';
  return `Another agent (${by}) was asked this in this folder: '${oneLine(question)}'. Its answer: ${quoted(answer) || '(nothing)'}${earlier}`
    + ' Check the answer against the files here: claims that are wrong, things it missed that the question asks for, things that do not hold.'
    + ' Do not change, create or delete any file, and do not wait for answers. Reply with your findings as a numbered list, most important first; leave out matters of taste.'
    + VERDICT_ASK;
}

/**
 * What the agent that answered is asked after a review that found something: its whole answer again, corrected, as that's what
 * is kept. In a new session (the old one wouldn't open) it's given its answer.
 * @param {string} question what it was asked
 * @param {AgentReview[]} reviews the reviews of this round that found something
 * @param {string | null} answer its answer, when it goes on in a new session; null when it's in the one it answered in
 */
export function answerFixPrompt(question, reviews, answer) {
  const found = reviews.map(r => `${agentKind(r.kind).name} found: ${quoted(r.text)}`).join(' ');
  const yours = answer === null ? '' : ` Your answer was: ${quoted(answer)}`;
  return `Your answer to '${oneLine(question)}' was reviewed.${yours} ${found} Correct your answer where these findings are right; where one is wrong, keep what you said.`
    + ' Nobody is watching, so do not wait for answers. Reply with your whole answer again, corrected, as it should be read on its own.';
}

/**
 * What the agent that did the work is asked after a review that found something.
 * @param {string} task the task's text
 * @param {AgentReview[]} reviews the reviews of this round that found something
 * @param {string} finish how it says it's done: what a terminal's agent calls, or '' for a reply
 */
export function fixPrompt(task, reviews, finish) {
  const found = reviews.map(r => `${agentKind(r.kind).name} found: ${quoted(r.text)}`).join(' ');
  return `Your work on the task '${oneLine(task)}' was reviewed. ${found} Fix what is right in these findings; where a finding is wrong, leave the code and say why.`
    + (finish || ' Nobody is watching, so do not wait for answers. When you finish, reply with a short summary of what you changed and what you left, first line first.');
}

/** The most of a check's output the agent gets: its end, where what failed is said. */
const CHECK_OUTPUT_MOST = 3000;

/**
 * What the agent that did the work is asked after the check failed.
 * @param {string} task the task's text
 * @param {string} command the check
 * @param {string} output what it printed
 * @param {string} finish how it says it's done, as fixPrompt's
 */
export function checkFixPrompt(task, command, output, finish) {
  const end = output.trim().slice(-CHECK_OUTPUT_MOST);
  return `Your work on the task '${oneLine(task)}' doesn't pass its check, '${oneLine(command)}'. It printed: ${end || '(nothing)'} Fix that.`
    + (finish || ' Nobody is watching, so do not wait for answers. When you finish, reply with a short summary of what you changed and what you left, first line first.');
}

/**
 * What the agent that did the work is asked when the user sends it back from Review, saying what's still wrong.
 * @param {string} task the task's text
 * @param {{ words: string, files: string }} said what the user says, and the files that go with it, as a prompt says them
 * @param {string | null} reply what it said it did, when it goes on in a new session; null when it's in the one it worked in
 * @param {string} finish how it says it's done: what a terminal's agent calls, or '' for a reply
 */
export function sendBackPrompt(task, { words, files }, reply, finish) {
  const done = reply === null ? '' : ` An agent worked on it and said: ${quoted(reply) || '(nothing)'}`;
  return `I looked at the work on the task '${oneLine(task)}' and it isn't done yet.${done} What I say about it: ${words.trim() || 'look at the files.'}${files} Go on from the work as it is and fix that.`
    + (finish || ' Nobody is watching, so do not wait for answers. When you finish, reply with a short summary of what you changed and what you left, first line first.');
}

/**
 * What a reviewer's reply says: whether it agrees, how many findings it named, and its text without the verdict's line. A reply
 * without a verdict doesn't agree: a reviewer that didn't say so hasn't approved the work.
 * @param {string} kind the reviewer
 * @param {string} reply
 * @returns {AgentReview}
 */
export function readReview(kind, reply) {
  const verdict = VERDICT_LINE.exec(reply);
  const text = (verdict ? reply.replace(verdict[0], '') : reply).trim();
  const agrees = verdict?.[1].toUpperCase() === 'AGREE';
  const said = verdict?.[2] ? Number(verdict[2]) : null;
  // Its list's lines are counted only when it said it has findings: without a verdict, a list may be of what's fine.
  const count = agrees ? 0 : said ?? (verdict ? text.match(FINDING_LINE)?.length || null : null);
  return { kind, agrees, count, text: text || (agrees ? 'Nothing found.' : 'It gave no verdict.') };
}

/**
 * The reviewers' verdict on a task in Review, in a line.
 * @param {{ reviews?: AgentReview[], rounds?: number, agreed?: boolean }} review
 * @returns {{ agreed: boolean, text: string, more: string } | null} null when nobody reviewed it
 */
export function verdictOf(review) {
  const reviews = review.reviews ?? [];
  if (!reviews.length) return null;
  const rounds = review.rounds ?? 1;
  const after = `after ${rounds} ${rounds === 1 ? 'round' : 'rounds'}`;
  if (review.agreed) return { agreed: true, text: `${namesOf(reviews.map(r => r.kind))} ${new Set(reviews.map(r => r.kind)).size > 1 ? 'agree' : 'agrees'}`, more: after };
  const open = reviews.reduce((sum, r) => sum + (r.agrees ? 0 : r.count ?? 1), 0);
  return { agreed: false, text: `No agreement ${after}`, more: `${open} ${open === 1 ? 'point' : 'points'} still open` };
}
