import test from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { WORKER_STATE, WHERE, MOST_WORKERS, stopped, isLive, refusal, workerPrompt, branchFor, afterAgent, reportLine, askLine, stoppedLine, nested } = await import(`${js}/workerrules.js`);
const { AGENT_STATE } = await import(`${js}/constants.js`);

const ask = (over = {}) => ({ agent: 'codex', job: 'Review the change', prompt: 'Review the last commit.', where: WHERE.here, installed: ['claude', 'codex'], live: 0, fromWorker: false, remote: false, ...over });

test('a worker starts only with a known agent, a job, a prompt and a known place', () => {
  assert.equal(refusal(ask()), null);
  assert.equal(refusal(ask({ where: WHERE.worktree })), null);
  assert.match(refusal(ask({ agent: 'gemini' })), /agent is claude, codex, copilot or opencode\./);
  assert.match(refusal(ask({ installed: ['claude'] })), /isn’t installed/);
  assert.match(refusal(ask({ job: ' ' })), /name/);
  assert.match(refusal(ask({ prompt: '' })), /prompt/);
  assert.match(refusal(ask({ where: 'cloud' })), /here or worktree/);
});

test('a worker cannot start workers, an agent has four at most, and only on this computer', () => {
  assert.match(refusal(ask({ fromWorker: true })), /worker can’t start workers/);
  assert.equal(refusal(ask({ live: MOST_WORKERS - 1 })), null);
  assert.match(refusal(ask({ live: MOST_WORKERS })), /4 workers/);
  assert.match(refusal(ask({ remote: true })), /this computer/);
});

test('the worker is told how to report, on one line', () => {
  const prompt = workerPrompt('Review the last commit.\nBe brief.');
  assert.ok(prompt.startsWith('Review the last commit.\nBe brief.'));
  assert.match(prompt, /report_back/);
  assert.match(prompt, /ask_parent/);
  // A job that starts with a dash would be read as an option of the agent's command.
  assert.ok(workerPrompt('--help me').startsWith('Your job: --help me'));
});

test('a worktree branch is named after the job and the terminal', () => {
  assert.equal(branchFor('Review the change!', 't12'), 'worker/review-the-change-t12');
  assert.equal(branchFor('***', 't3'), 'worker/t3');
});

const fresh = { state: WORKER_STATE.working, started: false, turnOpen: false };

test('a worker follows its agent: working, needs you, and stopped when a turn ends with no report', () => {
  // Before its first turn an idle agent is only starting.
  assert.equal(afterAgent(fresh, AGENT_STATE.idle), fresh);
  const working = afterAgent(fresh, AGENT_STATE.working);
  assert.deepEqual(working, { state: WORKER_STATE.working, started: true, turnOpen: true });
  assert.equal(afterAgent(working, AGENT_STATE.needsInput).state, WORKER_STATE.needsYou);
  assert.equal(afterAgent(afterAgent(working, AGENT_STATE.needsInput), AGENT_STATE.working).state, WORKER_STATE.working);
  for (const end of [AGENT_STATE.idle, AGENT_STATE.done, AGENT_STATE.error, AGENT_STATE.exited]) {
    assert.equal(afterAgent(working, end).state, WORKER_STATE.stopped, end);
  }
});

test('a worker that asked waits through its turn\'s end, and works again once answered', () => {
  const asked = { state: WORKER_STATE.asked, started: true, turnOpen: true };
  // The turn that asked is still open: its own activity changes nothing.
  assert.equal(afterAgent(asked, AGENT_STATE.working), asked);
  const waiting = afterAgent(asked, AGENT_STATE.done);
  assert.deepEqual(waiting, { state: WORKER_STATE.asked, started: true, turnOpen: false });
  assert.equal(afterAgent(waiting, AGENT_STATE.working).state, WORKER_STATE.working);
  // Its agent gone, nobody is there to take the answer.
  assert.equal(afterAgent(asked, AGENT_STATE.exited).state, WORKER_STATE.stopped);
  assert.equal(afterAgent(waiting, AGENT_STATE.exited).state, WORKER_STATE.stopped);
  assert.deepEqual(stopped(waiting), { state: WORKER_STATE.stopped, started: true, turnOpen: false });
  // No state yet (the agent hasn't said anything) changes nothing.
  assert.equal(afterAgent(fresh, undefined), fresh);
});

test('a worker that reported or stopped stays so', () => {
  for (const state of [WORKER_STATE.done, WORKER_STATE.stopped]) {
    const over = { state, started: true, turnOpen: false };
    assert.equal(afterAgent(over, AGENT_STATE.working), over);
    assert.equal(afterAgent(over, AGENT_STATE.idle), over);
    assert.equal(isLive(state), false);
  }
  assert.ok([WORKER_STATE.working, WORKER_STATE.needsYou, WORKER_STATE.asked].every(isLive));
});

test('what the agent is woken with names the worker, its terminal and what to do', () => {
  const w = { agentName: 'Codex', job: 'Review the change', pane: 't12' };
  assert.equal(reportLine(w, 'Two problems.\nBoth in retry.js.'), '[Termilly] Your worker Codex (Review the change, terminal t12) reports: Two problems. Both in retry.js.');
  assert.match(askLine(w, 'Tests too?'), /^\[Termilly\] Your worker Codex \(Review the change, terminal t12\) asks: Tests too\? Answer it with send_to_terminal/);
  assert.match(stoppedLine(w), /stopped without a report\. read_terminal_output/);
});

test('in the sidebar a worker comes right under its agent', () => {
  const tab = (id, parent) => ({ id, ...(parent ? { worker: { parent } } : {}) });
  const [a, b, w1, c, w2, lost] = [tab('a'), tab('b'), tab('w1', 'a'), tab('c'), tab('w2', 'a'), tab('lost', 'gone')];
  assert.deepEqual(nested([a, b, w1, c, w2, lost]).map(r => [r.tab.id, r.child]),
    [['a', false], ['w1', true], ['w2', true], ['b', false], ['c', false], ['lost', false]]);
  assert.deepEqual(nested([a, b]).map(r => r.tab), [a, b], 'no workers: the list as it was');
});

const more = await import(`${js}/workerrules.js`);
const { BRANCH_FROM, REVIEW_OFF, REVIEW_NEXT, reviewerFor, openNotesLine, afterReview, reportLine: report, workerLine, families, foldOf } = more;

test('a worker starts from its agent\'s branch or the workspace\'s, and a review needs a worktree', () => {
  assert.equal(refusal(ask({ where: WHERE.worktree, branchFrom: BRANCH_FROM.workspace })), null);
  assert.match(refusal(ask({ where: WHERE.worktree, branchFrom: 'main' })), /branch_from is starter or workspace/);
  assert.equal(refusal(ask({ where: WHERE.worktree, review: 'claude' })), null);
  assert.match(refusal(ask({ where: WHERE.worktree, review: 'gemini' })), /review is/);
  assert.match(refusal(ask({ where: WHERE.worktree, review: 'opencode', installed: ['claude', 'codex'] })), /opencode isn’t installed/);
  assert.match(refusal(ask({ where: WHERE.here, review: 'claude' })), /where = worktree/);
});

test('the reviewer is the one the agent names, else the workspace\'s, and only for a worktree', () => {
  assert.equal(reviewerFor({ asked: 'codex', workspace: 'claude', where: WHERE.worktree }), 'codex');
  assert.equal(reviewerFor({ asked: '', workspace: 'claude', where: WHERE.worktree }), 'claude');
  assert.equal(reviewerFor({ asked: REVIEW_OFF, workspace: 'claude', where: WHERE.worktree }), null);
  assert.equal(reviewerFor({ asked: '', workspace: '', where: WHERE.worktree }), null);
  assert.equal(reviewerFor({ asked: '', workspace: 'claude', where: WHERE.here }), null, 'nothing to review in the starter\'s own folder');
});

test('a reviewed worker is told to commit, and what a review leads to', () => {
  assert.match(workerPrompt('Fix it.', { reviewed: true }), /Commit your work before report_back/);
  assert.doesNotMatch(workerPrompt('Fix it.'), /Commit your work/);
  assert.equal(afterReview({ rounds: 0, problems: false }), REVIEW_NEXT.done);
  assert.equal(afterReview({ rounds: 0, problems: true }), REVIEW_NEXT.fix);
  assert.equal(afterReview({ rounds: 1, problems: true }), REVIEW_NEXT.user, 'one round of fixes, then it is the user\'s');
});

test('a reviewed report says so to the agent', () => {
  const w = { agentName: 'Codex', job: 'withSession', pane: 't4' };
  assert.equal(report(w, 'Done.', 'Claude found nothing to change'), '[Termilly] Your worker Codex (withSession, terminal t4) reports (Claude found nothing to change): Done.');
});

test('notes still open after the fix round are told as open, with what they say', () => {
  assert.equal(openNotesLine('Codex', { count: 1, text: 'NaN throws.\nVERDICT: FINDINGS 1' }), 'Codex still has 1 note, not fixed: NaN throws. VERDICT: FINDINGS 1');
  assert.match(openNotesLine('Codex', { count: null, text: 'x' }), /^Codex still has notes, not fixed: x$/);
});

test('a worker\'s row says where it stands once its own agent is quiet', () => {
  const name = 'Codex';
  assert.equal(workerLine({ state: WORKER_STATE.working, rounds: 0 }, name), null, 'working: the agent\'s own line');
  assert.equal(workerLine({ state: WORKER_STATE.reviewing, rounds: 0 }, name), 'In review by Codex');
  assert.equal(workerLine({ state: WORKER_STATE.working, rounds: 1 }, name), 'Fixing review notes');
  assert.equal(workerLine({ state: WORKER_STATE.done, reviewed: 'Codex found nothing to change' }, name), 'Reviewed');
  assert.equal(workerLine({ state: WORKER_STATE.done }, name), 'Reported');
  assert.equal(workerLine({ state: WORKER_STATE.stopped }, name), 'Stopped without a report');
  assert.ok(isLive(WORKER_STATE.reviewing), 'in review still counts toward the four');
});

test('a worker in review stays so whatever its agent does', () => {
  const reviewing = { state: WORKER_STATE.reviewing, started: true, turnOpen: false };
  assert.equal(afterAgent(reviewing, AGENT_STATE.idle), reviewing);
  assert.equal(afterAgent(reviewing, AGENT_STATE.working), reviewing);
});

test('in the sidebar an agent\'s workers fold under it, and one that needs you shows folded', () => {
  const tab = (id, parent, state = WORKER_STATE.working) => ({ id, ...(parent ? { worker: { parent, state } } : {}) });
  const [a, w1, b, w2] = [tab('a'), tab('w1', 'a'), tab('b'), tab('w2', 'a', WORKER_STATE.needsYou)];
  assert.deepEqual(families([a, w1, b, w2]).map(f => [f.tab.id, f.workers.map(w => w.id)]), [['a', ['w1', 'w2']], ['b', []]]);
  assert.deepEqual(foldOf([w1, w2]), { count: 2, needsYou: true });
  assert.deepEqual(foldOf([w1]), { count: 1, needsYou: false });
});

test('a worker\'s reviewer is listed with the agent that started the worker', () => {
  const tab = (id, parent) => ({ id, ...(parent ? { worker: { parent, state: WORKER_STATE.working } } : {}) });
  const [a, w, r, loop] = [tab('a'), tab('w', 'a'), tab('r', 'w'), tab('loop', 'loop')];
  assert.deepEqual(families([a, w, r, loop]).map(f => [f.tab.id, f.workers.map(x => x.id)]), [['a', ['w', 'r']], ['loop', []]]);
});

test('the agent hears which way the user sent its worker\'s branch', () => {
  const { routeLine } = more;
  assert.equal(routeLine({ agentName: 'Codex', job: 'withSession', pane: 't4' }, 'Open a pull request', 'worker/with-session-w3'),
    '[Termilly] For your worker Codex (withSession, terminal t4) the user picked: Open a pull request, for its branch worker/with-session-w3. Don\'t do that yourself.');
});

const { fixRound, quitInReview } = more;

test('a worker that quit while its branch is reviewed keeps its report: the notes go to the user, not back to it', () => {
  const w = { ...fresh, state: WORKER_STATE.reviewing, report: 'Done.', rounds: 0 };
  const quit = quitInReview(w);
  assert.equal(quit.state, WORKER_STATE.reviewing, 'the review goes on');
  assert.equal(quit.report, 'Done.');
  assert.equal(afterReview({ rounds: 0, problems: true, gone: quit.gone }), REVIEW_NEXT.user);
  assert.equal(afterReview({ rounds: 0, problems: false, gone: true }), REVIEW_NEXT.done);
  assert.equal(quitInReview({ ...fresh, state: WORKER_STATE.working }).state, WORKER_STATE.stopped, 'at work: it stopped');
});

test('the fix round is a turn of its own: the last turn ending late doesn\'t stop it', () => {
  const w = { ...fresh, state: WORKER_STATE.reviewing, started: true, turnOpen: true, report: 'Done.', rounds: 0 };
  const fixing = fixRound(w);
  assert.equal(fixing.state, WORKER_STATE.working);
  assert.equal(fixing.rounds, 1);
  assert.equal(fixing.report, null);
  assert.equal(afterAgent(fixing, AGENT_STATE.idle).state, WORKER_STATE.working, 'the idle of the turn it reported in');
  const working = afterAgent(fixing, AGENT_STATE.working);
  assert.equal(afterAgent(working, AGENT_STATE.idle).state, WORKER_STATE.stopped, 'its own turn ending without a report');
});

test('a worker closed while its branch is reviewed has reported: its report goes on now, as the review closes with it', () => {
  const w = { ...fresh, state: WORKER_STATE.reviewing, report: 'Done.', rounds: 0 };
  assert.equal(quitInReview(w, true).state, WORKER_STATE.done);
  assert.equal(quitInReview(w, true).report, 'Done.');
  assert.equal(quitInReview({ ...fresh, state: WORKER_STATE.working }, true).state, WORKER_STATE.stopped);
});

test('a worker\'s guides come after its job and before how to report, which stays last', () => {
  const prompt = workerPrompt('Fix it.', { guides: ['Only the job.', '', 'Commit when you finish.'] });
  assert.match(prompt, /^Fix it\.\n\nOnly the job\.\n\nCommit when you finish\.\nYou are a worker another agent started in Termilly\./);
  assert.ok(workerPrompt('Fix it.').startsWith('Fix it.\nYou are a worker'), 'no guides: as before');
});
