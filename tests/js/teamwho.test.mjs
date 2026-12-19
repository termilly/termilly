// Tests for who does each task on a run's pages (src/Termilly.Desktop/wwwroot/js/teamwho.js): the plan, the Map,
// Activity, the notification center, the accept card and the summary name a specialist by its own name.
// Run with: node --test tests/js/teamwho.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';


const js = '../../src/Termilly.Desktop/wwwroot/js';
const { planViewHtml, planCardHtml, planRowsHtml } = await import(`${js}/teamplan.js`);
const { teamAskEntries } = await import(`${js}/teaminbox.js`);
const { teams } = await import(`${js}/teamstate.js`);
const { acceptCardHtml, acceptShort, reviewersText } = await import(`${js}/teamaccept.js`);
const { drawLine } = await import(`${js}/teamviews.js`);
const { places, routes } = await import(`${js}/teammap.js`);
const { summaryActivityHtml, ACT_FILTER } = await import(`${js}/teamactivity.js`);
const { summaryHtml, defaultChoice } = await import(`${js}/teamsummary.js`);

const member = (id, role, name, over = {}) => ({ id, role, name, agent: 'claude', model: '', state: 'off', task: null, cost: 0, ...over });
const task = (number, title, over = {}) => ({ number, title, details: '', role: 'builder', after: [], state: 'planned', member: null, rounds: 0, ...over });

/** A run whose team has a specialist of each kind, listed before the team's own Builder and Reviewer. */
function run(over = {}) {
  return {
    id: 'r1', name: 'Export', goal: 'Pages export', baseBranch: 'main', teamBranch: 'team/export', check: '', state: 'running',
    started: '2026-12-07T10:00:00Z', cost: 0, team: { name: 'Full team', costLimit: 0, buildersAtOnce: 2, asks: { land: true } }, todo: null, alsoTodo: [],
    members: [
      member('orchestrator', 'orchestrator', 'Orchestrator'),
      member('s1', 'builder', 'Docs writer', { specialist: true }),
      member('s2', 'reviewer', 'Security', { specialist: true, agent: 'codex' }),
      member('b1', 'builder', 'Builder 1'),
      member('reviewer', 'reviewer', 'Reviewer'),
      member('designer', 'designer', 'Designer'),
    ],
    tasks: [
      task(1, 'Writer'), task(2, 'Mock-up', { role: 'designer' }), task(3, 'Docs', { who: 'Docs writer' }),
      task(4, 'Check paths', { role: 'reviewer', who: 'Security', after: [3] }),
    ],
    inbox: [], messages: [], planNote: '', accepted: [], ...over,
  };
}

test('the plan names who does each task with its agent, and a review says what it reviews', () => {
  const html = planViewHtml(run(), { id: 'i1' }, () => '');
  const doers = [...html.matchAll(/class="tm-prole">(.*?)<\/div>/gs)].map(m => m[1]);
  assert.deepEqual(doers.map(d => d.replace(/<[^>]*>/g, '').trim()), ['Builder', 'Designer', 'Docs writer', 'Security']);
  assert.ok(doers.every(d => d.includes('tm-agent')), 'each has a badge');
  assert.match(html, /tm-pafter">reviews #3</);
  assert.doesNotMatch(html, /after #3/);
});

test('a plan of one task is not given to a specialist that merely works as Builder or Reviewer', () => {
  const html = planViewHtml(run({ tasks: [task(1, 'Export', { details: 'Pages export' })] }), { id: 'i1' }, () => '');
  assert.match(html, /Builder 1 builds it in one go, then the Reviewer checks it\./);
});

test('the accept card and the notification center name every reviewer that approved, and the specialist that built', () => {
  const r = run();
  const done = { ...r.tasks[2], state: 'approved', builtBy: 'Docs writer' };
  r.tasks[2] = done;
  const card = acceptCardHtml(r, { id: 'i1', task: 3 }, null);
  assert.match(card, /Built by <b>Docs writer<\/b>/);
  assert.match(card, /<b>Reviewer<\/b> and <b>Security<\/b> approved/);
  assert.match(acceptShort(r, done), /^Built by Docs writer · Reviewer and Security approved/);
  assert.equal(reviewersText(r, done), 'the Reviewer and Security');
  assert.equal(reviewersText(r, { ...r.tasks[0], state: 'approved' }), 'the Reviewer');
});

test('a specialist is not taken for the team\'s Reviewer where the team has none', () => {
  const r = run();
  r.members = r.members.filter(m => m.id !== 'reviewer');
  assert.match(acceptShort(r, { ...r.tasks[0], state: 'approved' }), /^No Reviewer in this team/);
  assert.match(acceptShort(r, { ...r.tasks[2], state: 'approved' }), /Security approved/);
});

test('the Map shows both reviewers at work on their task', () => {
  const r = run();
  for (const m of r.members.filter(x => x.role === 'reviewer')) Object.assign(m, { state: 'working', task: 3 });
  r.tasks[2].member = 's1';
  const { reviews } = routes(r.members, places(r.members), false, r.tasks);
  assert.deepEqual(reviews.map(v => v.task), [3, 3]);
});

test('Activity\'s Reviews filter keeps what goes to a review specialist, by its name', () => {
  const messages = [{ from: 'orchestrator', to: 's2', kind: 'note', text: 'Look at paths', at: '2026-12-07T10:00:00Z' }];
  const html = summaryActivityHtml(run({ messages }), { folded: false, filter: ACT_FILTER.reviews });
  assert.match(html, /<b>Orchestrator<\/b> to Security: Look at paths/);
});

test('the summary names the specialist that built and everyone that reviewed', () => {
  const r = run({ summary: { met: true, text: '', tasks: [], noticed: [], at: '2026-12-07T11:00:00Z', merge: { ok: true, why: '' } } });
  r.tasks = r.tasks.map(t => ({ ...t, state: 'landed' }));
  const html = summaryHtml(r, defaultChoice(r), { folded: true, filter: ACT_FILTER.all });
  assert.match(html, /Built by Docs writer\. Reviewed by the Reviewer and Security, approved first time/);
  assert.match(html, /Security reviewed #3</);
  assert.match(html, /Security reviewed #3 before it was accepted/);
});

test('a plan of one task shows the agent badge of who does it', () => {
  const html = planViewHtml(run({ tasks: [task(1, 'Export', { details: 'Pages export' })] }), { id: 'i1' }, () => '');
  assert.equal(html.match(/Builder 1/g)?.length, 2, 'in the facts and the sentence');
  assert.doesNotMatch(html, /tm-prole/);
  assert.match(html, /tm-pone-who">(?:(?!<\/div>)[^])*tm-agent(?:(?!<\/div>)[^])*Builder 1 builds it/);
});

test('the notification row names the specialist that built and both that approved', () => {
  const r = run({ inbox: [{ id: 'i1', kind: 'land', task: 3, from: 'reviewer', text: '', forYou: true, answer: null, at: '2026-12-07T10:00:00Z' }] });
  r.tasks[2] = { ...r.tasks[2], state: 'approved', builtBy: 'Docs writer' };
  teams.runs = [r];
  assert.match(teamAskEntries()[0].html, /Built by Docs writer · Reviewer and Security approved/);
  teams.runs = [];
});

test('nobody has approved a task in review or sent back, nor a design', () => {
  const r = run();
  for (const state of ['review', 'sent-back']) assert.equal(reviewersText(r, { ...r.tasks[2], state }), '');
  assert.equal(reviewersText(r, { ...r.tasks[1], state: 'landed' }), '');
});

test('the summary claims no review that did not happen, and escapes findings once', () => {
  const r = run({ summary: { met: false, text: '', tasks: [], noticed: [], at: '2026-12-07T11:00:00Z', merge: { ok: true, why: '' } } });
  r.tasks = [{ ...r.tasks[0], state: 'landed', rounds: 1, findings: 'a < b & c' }, { ...r.tasks[1], state: 'landed' },
    { ...r.tasks[2], state: 'sent-back' }, r.tasks[3]];
  const html = summaryHtml(r, defaultChoice(r), { folded: true, filter: ACT_FILTER.all });
  assert.match(html, /went back 1 time: a &lt; b &amp; c</);
  assert.match(html, /tm-sum-meta">Accepted</);
  assert.doesNotMatch(html, /Security reviewed/);
});

test('how it was checked claims the Reviewer only for the tasks it approved', () => {
  const r = run({ summary: { met: true, text: '', tasks: [], noticed: [], at: '2026-12-07T11:00:00Z', merge: { ok: true, why: '' } } });
  r.tasks = [{ ...r.tasks[0], state: 'landed' }, { ...r.tasks[1], state: 'landed' }];
  const html = () => summaryHtml(r, defaultChoice(r), { folded: true, filter: ACT_FILTER.all });
  assert.match(html(), /#1 was reviewed by the Reviewer before being accepted/);
  assert.doesNotMatch(html(), /Every task was reviewed/);
  r.tasks.pop();
  assert.match(html(), /Every task was reviewed by the Reviewer/);
});

test('both plan approval cards show who does each task; only the run page\'s has the agent badge and what it waits for', () => {
  const inCenter = planCardHtml(run(), { id: 'i1' }, true);
  const onPage = planRowsHtml(run());
  for (const [html, badge] of /** @type {[string, boolean][]} */ ([[inCenter, false], [onPage, true]])) {
    const doers = [...html.matchAll(/class="tm-prole">(.*?)<\/div>/gs)].map(m => m[1]);
    assert.deepEqual(doers.map(d => d.replace(/<svg.*?<\/svg>|<[^>]*>/gs, '').trim()), ['Builder', 'Designer', 'Docs writer', 'Security']);
    assert.ok(doers.every(d => d.includes('tm-agent') === badge));
  }
  assert.match(onPage, /reviews #3/);
  assert.doesNotMatch(inCenter, /(after|reviews) #/);
});

test('an accepted specialist task nobody was to review says so', () => {
  const r = run({ summary: { met: true, text: '', tasks: [], noticed: [], at: '2026-12-07T11:00:00Z', merge: { ok: true, why: '' } } });
  r.members = r.members.filter(m => m.role !== 'reviewer');
  r.tasks = [{ ...r.tasks[2], state: 'landed' }];
  const html = summaryHtml(r, defaultChoice(r), { folded: true, filter: ACT_FILTER.all });
  assert.match(html, /tm-sum-meta">Built by Docs writer. Not reviewed</);
  assert.doesNotMatch(html, /approved first time/);
});

test('the Line names a specialist before its task starts and after it lands', () => {
  for (const state of ['planned', 'landed']) {
    const el = /** @type {any} */ ({ innerHTML: '', querySelector: () => null });
    drawLine(el, run({ tasks: [task(3, 'Docs', { who: 'Docs writer', state, builtBy: state === 'landed' ? 'Docs writer' : null })] }));
    assert.match(el.innerHTML, /tm-task-who">[^]*tm-agent[^]*Docs writer</, state);
  }
});

test('a design in a team without a Designer is shown as a Builder’s, label and badge', () => {
  const r = run({ tasks: [task(1, 'Writer'), task(2, 'Mock-up', { role: 'designer' })] });
  r.members = r.members.filter(m => m.role !== 'designer');
  r.members.find(m => m.id === 'b1').agent = 'codex';
  const html = planViewHtml(r, { id: 'i1' }, () => '');
  const doers = [...html.matchAll(/class="tm-prole">(.*?)<[/]div>/gs)].map(m => m[1]);
  assert.equal(doers[1], doers[0]);
  assert.match(doers[1], /Builder/);
});
