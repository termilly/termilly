// Tests for a team run's members in the sidebar (src/Termilly.Desktop/wwwroot/js/teamrows.js): a working member says what
// it does now and spins, one that needs you has the yellow dot, one that waits is dimmed.
// Run with: node --test tests/js/teamrowslive.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { memberRowHtml } = await import(`${js}teamrows.js`);
const { fileLine } = await import(`${js}agentline.js`);
const { state } = await import(`${js}store.js`);
const { AGENT_STATE, MEMBER_STATE, TEAM_TASK_STATE, SETTING_VALUES } = await import(`${js}constants.js`);

const run = { id: 'r', tasks: [{ number: 9, title: 'Pin <house> rules', state: TEAM_TASK_STATE.working }] };
/** A member's row, with its terminal's agent as given. */
function rowOf(memberState, agent, task = 9) {
  state.tabs.clear();
  state.tabs.set('t', { id: 't', team: { run: 'r', member: 'b1' }, agent });
  return memberRowHtml(run, { id: 'b1', name: 'Builder 1', agent: 'claude', state: memberState, task, doing: '' });
}
const doingOf = html => html.match(/class="run-doing[^"]*">([^<]*)</)?.[1];
const working = { state: AGENT_STATE.working, line: 'Editing D:/My code/app/Teams/TeamBriefs.cs' };

test('a working member says its task\'s number, what it does now, and spins', () => {
  const html = rowOf(MEMBER_STATE.working, working);
  assert.match(html, /<span class="run-num">#9<\/span>/);
  assert.equal(doingOf(html), 'Editing TeamBriefs.cs');
  assert.match(html, /class="activity spin mini"/);
});

test('its tooltip has the task\'s name and state, and the whole line', () => {
  const title = rowOf(MEMBER_STATE.working, working).match(/title="([^"]*)"/)?.[1] ?? '';
  assert.match(title, /^Builder 1: #9 /);
  assert.match(title, /Pin &lt;house&gt; rules/);
  assert.match(title, /D:\/My code\/app\/Teams\/TeamBriefs\.cs/);
});

test('with no live line, the line of an ended turn, or the line turned off in Settings, the words stay as they were', () => {
  const before = doingOf(rowOf(MEMBER_STATE.waiting, null));
  assert.match(before, /^#9 /);
  assert.equal(doingOf(rowOf(MEMBER_STATE.working, { state: AGENT_STATE.working, line: null })), before);
  assert.equal(doingOf(rowOf(MEMBER_STATE.working, { state: AGENT_STATE.done, line: 'Done: all of it' })), before);
  const was = state.settings.agents.line;
  state.settings.agents.line = SETTING_VALUES.agentLine.off;
  try {
    assert.equal(doingOf(rowOf(MEMBER_STATE.working, working)), before);
  } finally {
    state.settings.agents.line = was;
  }
});

test('a member that needs you says so, with the yellow dot', () => {
  const html = rowOf(MEMBER_STATE.asking, { state: AGENT_STATE.needsInput, line: 'Allow Bash?' });
  assert.match(html, /<span class="run-num">#9<\/span>/);
  assert.equal(doingOf(html), 'Needs you');
  assert.match(html, /class="activity needs mini"/);
});

test('a member that waits stands still, and one without a task has no number', () => {
  assert.doesNotMatch(rowOf(MEMBER_STATE.waiting, { state: AGENT_STATE.idle }), /class="activity/);
  const html = rowOf(MEMBER_STATE.working, working, null);
  assert.doesNotMatch(html, /run-num/);
  assert.equal(doingOf(html), 'Editing TeamBriefs.cs');
});

test('a line about a file keeps only the file\'s name; others stay whole', () => {
  assert.equal(fileLine('Reading …/js/teamform.js'), 'Reading teamform.js');
  assert.equal(fileLine('Writing C:\\a b\\c.txt'), 'Writing c.txt');
  assert.equal(fileLine('Reading a web page'), 'Reading a web page');
  assert.equal(fileLine('Running node tests/js/a.mjs'), 'Running node tests/js/a.mjs');
});
