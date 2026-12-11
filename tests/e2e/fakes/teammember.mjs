// @ts-check
// A fake agent team member (tests/e2e/teams.e2e.mjs): started by fakes/agent.mjs in a member's terminal (TERMILLY_TEAM
// set), it plays its role from its brief, as a real agent would through Termilly's team tools and hooks: it calls the
// team API over Termilly's pipe as its terminal, and sends Stop when its turn ends. Lines Termilly types into it (an
// answer, a review's findings, "every task is accepted") start its next turn.
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeFileSync, appendFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';

const pane = process.env.TERMILLY_PANE_ID ?? '';
const pipe = process.env.TERMILLY_PIPE ?? '';
const log = (/** @type {object} */ event) => process.env.E2E_AGENT_LOG && appendFileSync(process.env.E2E_AGENT_LOG, JSON.stringify({ team: true, pane, ...event }) + '\n');

/** How often a held plan looks whether it may go on. */
const HELD_CHECK_MS = 100;

/** Waits until a test lets it go on, with a file. @param {string} file */
async function there(file) {
  while (!existsSync(file)) await new Promise(resolve => setTimeout(resolve, HELD_CHECK_MS));
}

/** The folder its brief holds it in: lines typed later don't say it. @type {string | undefined} */
let holdIn;

/**
 * Holds a task's build or review for a test: with "Hold in <folder>." in the goal, until <folder>/<step>-<n> is there.
 * @param {string} brief @param {'build' | 'review'} step @param {number} n
 */
async function hold(brief, step, n) {
  holdIn = /Hold in (\S+)\./.exec(brief)?.[1] ?? holdIn;
  if (holdIn) await there(join(holdIn, `${step}-${n}`));
}

/** One line to Termilly's pipe, and its answer. @param {object} message */
function send(message) {
  const path = process.platform === 'win32' ? `\\\\.\\pipe\\${pipe}` : join(tmpdir(), `CoreFxPipe_${pipe}`);
  return new Promise((resolve, reject) => {
    const socket = connect(path);
    let reply = '';
    socket.on('connect', () => socket.write(JSON.stringify({ v: 1, pane, ...message }) + '\n'));
    socket.on('data', d => {
      reply += d;
      if (reply.includes('\n')) {
        socket.end();
        resolve(reply.trim() ? JSON.parse(reply) : null);
      }
    });
    socket.on('error', reject);
  });
}

/** A team tool's call, as the member's MCP server makes it. @param {string} method @param {object} [args] */
async function call(method, args = {}) {
  const reply = await send({ api: method, from: pane, ...args });
  log({ call: method, reply });
  return reply;
}

/** Its session: the one it resumes (a real agent keeps its id on a resume), or one of its own. */
let session = `fake-${pane}`;
/** Its turn's end, as its Stop hook tells it. */
const stop = () => send({ event: 'Stop', session });
/** A turn starts, as its UserPromptSubmit hook tells it. */
const working = () => send({ event: 'UserPromptSubmit', session });

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

/** The builder's work: a file for its task, committed. @param {number} n @param {number} round */
function build(n, round) {
  writeFileSync(`task-${n}.txt`, `task ${n}, round ${round}\n`);
  git('add', '.');
  git('-c', 'user.email=fake@example.com', '-c', 'user.name=Fake', 'commit', '-q', '-m', `Task ${n} round ${round}`);
  return git('rev-parse', 'HEAD');
}

/** A specialist's work: first a file outside the ones it may change, then, refused, the same work inside them. @param {number} n */
async function buildWithinLimit(n) {
  const report = (/** @type {string} */ commit) => call('team_report', { state: 'done', commit, summary: `task ${n} written` });
  const reply = /** @type {{ result?: string }} */ (await report(build(n, 1)));
  if (!reply.result?.startsWith('Not sent to review')) return;
  rmSync(`task-${n}.txt`);
  mkdirSync('docs', { recursive: true });
  writeFileSync(`docs/task-${n}.md`, `task ${n}\n`);
  git('add', '-A');
  git('-c', 'user.email=fake@example.com', '-c', 'user.name=Fake', 'commit', '-q', '-m', `Task ${n} in docs`);
  await report(git('rev-parse', 'HEAD'));
}

/** The whole brief: one too long for a command line is read with read_brief, part by part. @param {string} started */
async function briefOf(started) {
  if (!/call read_brief/.test(started)) return started;
  let brief = '';
  for (let part = 1, more = true; more; part++) {
    const text = String((/** @type {{ result?: string }} */ (await call('team_brief', { part }))).result ?? '');
    more = /call read_brief with part/.test(text);
    brief += text;
  }
  return brief;
}

/** A builder's question, with "Ask a question first." in the goal (allow-everything-team.e2e.mjs). */
const QUESTION = 'Should task one keep the old file?';
const QUESTION_CHOICES = ['Keep it', 'Remove it'];
/** Words in the goal that make a builder ask: for a command's permission (as its hook), or the user a question. */
const ASKS = /Ask (permission for each task|a question first)\./;

/** The task whose permission prompt waits for its answer, typed into the terminal (Enter is Yes). @type {number | null} */
let asking = null;

/**
 * Asks to run a command, as Claude Code's PermissionRequest hook does: true when Termilly answered allow (its terminal
 * allows everything), so it runs on with nobody asked.
 * @param {number} n
 */
async function askPermission(n) {
  const reply = /** @type {{ allow?: boolean } | null} */ (await send({ event: 'PermissionRequest', session, tool: 'Bash', target: `rm -rf build-${n}` }));
  log({ permission: n, allowed: reply?.allow === true });
  return reply?.allow === true;
}

/** A builder's task: built, committed and reported. @param {string} brief @param {number} n */
async function buildTask(brief, n) {
  rounds.set(n, (rounds.get(n) ?? 0) + 1);
  await hold(brief, 'build', n);
  const commit = build(n, rounds.get(n) ?? 1);
  await call('team_report', { state: 'done', commit, summary: `task ${n} written` });
}

/** @param {string} brief */
async function turn(brief, first) {
  await working();
  if (/You are the Orchestrator/.test(brief) && first) {
    await call('team_goal_line', { summary: 'Two files, each with a line of its own' });
    // A test looks at the planning page for as long as it needs: the plan comes once its file is there.
    const once = /Plan once (\S+) exists/.exec(brief)?.[1];
    if (once) await there(once);
    // Held tasks are looked at side by side: the second doesn't wait for the first.
    const after = /Hold in /.test(brief) ? {} : { after: [1] };
    const who = /Give task two to the ([\w ]+)\./.exec(brief)?.[1];
    await call('team_plan', { plan: [{ title: 'Write task one' }, { title: 'Write task two', ...after, ...(who ? { who } : {}) }], note: 'Two small tasks.', short: once ? 'One file, then the other. Nothing else changes.' : '' });
  } else if (/Every task is accepted/.test(brief)) {
    await call('team_done', { summary: 'Both tasks are done.' });
  } else if (/You may change only these files/.test(brief)) {
    await buildWithinLimit(Number(/#(\d+)/.exec(brief)?.[1] ?? 1));
  } else if (/You are a builder/.test(brief) && ASKS.test(brief)) {
    const n = Number(/#(\d+)/.exec(brief)?.[1] ?? 1);
    // Not allowed: it waits on its prompt, as an agent does, with no Stop; the answer typed into it goes on.
    if (/Ask permission for each task\./.test(brief) && !await askPermission(n)) {
      asking = n;
      return;
    }
    if (/Ask a question first\./.test(brief)) await call('team_report', { state: 'blocked', question: QUESTION, choices: QUESTION_CHOICES, recommended: QUESTION_CHOICES[0] });
    else await buildTask(brief, n);
  } else if (/You are a builder/.test(brief) || /came back/.test(brief)) {
    await buildTask(brief, Number(/#(\d+)/.exec(brief)?.[1] ?? 1));
  } else if (/You are the Reviewer/.test(brief)) {
    const commit = /at commit ([0-9a-f]{7,})/.exec(brief)?.[1] ?? '';
    await hold(brief, 'review', Number(/#([0-9]+)/.exec(brief)?.[1] ?? 1));
    await call('team_review', { commit, verdict: 'approve', findings: '' });
  }
  await stop();
}

/** How many times each task was built here. @type {Map<number, number>} */
const rounds = new Map();

/** Its permission prompt was answered Yes (Enter): the command runs, and the task goes on to its end. */
async function answered() {
  const n = /** @type {number} */ (asking);
  asking = null;
  log({ permissionAnswered: n });
  await working();
  await buildTask('', n);
  await stop();
}

/**
 * Runs the member: its brief is the first turn; each line typed into it, another.
 * @param {string} started its command line's prompt @param {string | null} [resume] the session it resumes
 */
export async function runMember(started, resume = null) {
  if (resume) session = resume;
  process.stdout.write(`Fake team member started\r\n`);
  const brief = await briefOf(started);
  log({ brief });
  await turn(brief, true);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  let typed = '';
  process.stdin.on('data', async data => {
    const text = data.toString().replace(/\x1b\[20[01]~/g, '');
    if (!text.includes('\r')) {
      typed += text;
      return;
    }
    typed += text.split('\r')[0];
    const line = typed;
    typed = '';
    log({ typed: line });
    if (asking !== null && !line.trim()) await answered();
    else if (line.trim()) await turn(line, false);
  });
  process.stdin.resume();
}
