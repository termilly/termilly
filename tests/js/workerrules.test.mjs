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
