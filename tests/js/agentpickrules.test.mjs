// Tests for the agent picker's rules (src/Termilly.Desktop/wwwroot/js/agentpickrules.js; research/mockups/reviewer-picker
// A): a line on top says who is picked, the agents are tabs with one agent's models under them, the effort slider is
// named after the model it sets, and Reset goes back to Termilly's own pick.
// Run with: node --test tests/js/agentpickrules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { pickerView, pickerHeaderHtml, RESET_LABEL, OWN_PICK_LABEL } = await import(`${js}/agentpickrules.js`);
const { AGENT_KIND } = await import(`${js}/constants.js`);

const EFFORTS = ['low', 'medium', 'high'];
const MODELS = {
  [AGENT_KIND.claude]: [{ id: '', name: 'Default', efforts: EFFORTS }, { id: 'sonnet', name: 'Sonnet 5.5', efforts: EFFORTS }],
  [AGENT_KIND.codex]: [{ id: '', name: 'Default', efforts: [] }, { id: 'gpt-6', name: 'GPT-6', efforts: ['low', 'high'] }],
  [AGENT_KIND.openCode]: [{ id: '', name: 'Default', efforts: [] }],
};
const SONNET = { agent: AGENT_KIND.claude, model: 'sonnet', effort: 'medium' };
const OWN = { agent: AGENT_KIND.codex, model: '', effort: '' };
const view = (pick, shown = pick.agent, more = {}) => pickerView({ models: MODELS, pick, shown, own: OWN, ...more });

test('the line on top says who is picked in full, and Reset is offered for a pick of the user\'s own', () => {
  const v = view(SONNET);
  assert.deepEqual(v.who, { name: 'Claude Code', parts: 'Sonnet 5.5 · Medium' });
  assert.equal(v.reset, true);
  const html = pickerHeaderHtml(v, 'Reviewer');
  assert.match(html, /Reviewer<\/span><b>Claude Code<\/b><span[^>]*>Sonnet 5\.5 · Medium</);
  assert.match(html, new RegExp(`<button[^>]*data-reset[^>]*>${RESET_LABEL}</button>`));
});

test("Termilly's own pick says so, with nothing to reset; without one there is no Reset at all", () => {
  const v = view(OWN);
  assert.deepEqual(v.who, { name: 'Codex', parts: 'its own model' });
  assert.equal(v.reset, false);
  const html = pickerHeaderHtml(v, 'Reviewer');
  assert.doesNotMatch(html, /data-reset/);
  assert.match(html, new RegExp(OWN_PICK_LABEL));
  const none = pickerHeaderHtml(pickerView({ models: MODELS, pick: SONNET, shown: SONNET.agent }), 'Reviewer');
  assert.doesNotMatch(none, new RegExp(`${RESET_LABEL}|${OWN_PICK_LABEL}`));
});

test('the agents are tabs, the one shown on; its models alone are the rows, the picked one ticked', () => {
  const v = view(SONNET);
  assert.deepEqual(v.tabs.map(t => [t.label, t.on]), [['Claude', true], ['Codex', false], ['OpenCode', false]]);
  assert.deepEqual(v.rows.map(r => [r.label, r.picked]), [['Default', false], ['Sonnet 5.5', true]]);
  assert.match(pickerHeaderHtml(v, 'Reviewer'), /<button[^>]*class="on"[^>]*data-agent="claude"[^>]*>Claude<\/button>/);
});

test("another agent's tab shows its models with none ticked and no slider: nothing is picked there yet", () => {
  const v = view(SONNET, AGENT_KIND.codex);
  assert.deepEqual(v.rows.map(r => [r.label, r.picked]), [['Default', false], ['GPT-6', false]]);
  assert.equal(v.slider, null);
  assert.deepEqual(v.who, { name: 'Claude Code', parts: 'Sonnet 5.5 · Medium' });
});

test('picking a model picks its agent, and keeps the effort only where the model takes it', () => {
  const rows = view({ ...SONNET, effort: 'medium' }, AGENT_KIND.codex).rows;
  assert.deepEqual(rows[1].pick, { agent: AGENT_KIND.codex, model: 'gpt-6', effort: '' });
  assert.deepEqual(view({ ...SONNET, effort: 'high' }, AGENT_KIND.codex).rows[1].pick, { agent: AGENT_KIND.codex, model: 'gpt-6', effort: 'high' });
  assert.deepEqual(view(SONNET).rows[0].pick, { agent: AGENT_KIND.claude, model: '', effort: 'medium' });
});

test('the slider is named after the model it sets; a model that takes no effort has none', () => {
  assert.deepEqual(view(SONNET).slider, { levels: EFFORTS, current: 'medium', of: 'Sonnet 5.5' });
  assert.deepEqual(view({ ...SONNET, model: '', effort: '' }).slider, { levels: EFFORTS, current: '', of: 'Claude’s own model' });
  assert.equal(view(OWN).slider, null);
  assert.equal(view({ agent: AGENT_KIND.openCode, model: '', effort: '' }).slider, null);
});

test('the agent in this terminal, going on in its own session, is one row and has no slider', () => {
  const here = { here: AGENT_KIND.claude, hereOnly: true };
  const v = view({ agent: AGENT_KIND.claude, model: '', effort: '' }, AGENT_KIND.claude, here);
  assert.deepEqual(v.rows.map(r => [r.label, r.picked, r.pick]), [['Claude · in this terminal', true, { agent: AGENT_KIND.claude, model: '', effort: '' }]]);
  assert.equal(v.slider, null);
  assert.deepEqual(v.who, { name: 'Claude Code', parts: 'in this terminal' });
  assert.equal(view(SONNET, AGENT_KIND.codex, here).rows.length, 2);
});
