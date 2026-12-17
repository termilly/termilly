// Tests for the Custom view's picks (src/Termilly.Desktop/wwwroot/js/customview.js): which pick a step goes by, the
// picks an agent shows (its own when it is set apart, else the ones for all agents), and the changes Settings makes.
// Run with: node --test tests/js/customview.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { PICK, STEP_PICKS, PRESETS, DEFAULT_PICKS, ALL_AGENTS, pickOfStep, picksFor, isApart, setApart, withPick, withPicks } = await import(`${js}/customview.js`);
const { COMPACT_VERB, SETTING_VALUES } = await import(`${js}/constants.js`);

const { viewUnder } = SETTING_VALUES;
const preset = id => PRESETS.find(p => p.id === id).picks;
const START = Object.freeze({ all: DEFAULT_PICKS, agents: {} });

test('every verb\'s steps go by one pick: reads, searches, edits, commands and tests, and the rest as other tools', () => {
  const by = Object.fromEntries(COMPACT_VERB.all.map(verb => [verb, pickOfStep({ verb })]));
  assert.deepEqual(by, { Search: 'search', Read: 'read', List: 'read', Edit: 'edit', Write: 'edit', Run: 'run', Test: 'run', Web: 'search',
    Agent: 'other', Plan: 'other', Ask: 'other', MCP: 'other', Tool: 'other' });
  assert.equal(pickOfStep({ verb: 'Teleport' }), 'other');
  assert.deepEqual([...STEP_PICKS], ['read', 'search', 'edit', 'run', 'other']);
});

test('Start from offers what the four views showed: Minimal, Messages, Tools, Full', () => {
  assert.deepEqual(PRESETS.map(p => p.label), ['Minimal', 'Messages', 'Tools', 'Full']);
  const on = picks => Object.values(PICK).filter(p => picks[p]);
  assert.deepEqual([on(preset('minimal')), preset('minimal').under], [['time', 'end'], viewUnder.none]);
  assert.deepEqual([on(preset('messages')), preset('messages').under], [['words', 'thinking', 'time', 'end'], viewUnder.none]);
  assert.deepEqual([on(preset('tools')), preset('tools').under], [Object.values(PICK), viewUnder.failed]);
  assert.deepEqual([on(preset('full')), preset('full').under], [Object.values(PICK), viewUnder.everything]);
  assert.deepEqual(DEFAULT_PICKS, preset('tools'), 'Custom starts as Tools was');
});

test('an agent follows All agents until it is set apart; then it starts from those picks and keeps its own', () => {
  assert.equal(picksFor(START, 'codex'), START.all);
  assert.equal(isApart(START, 'codex'), false);
  const apart = setApart(START, 'codex', true);
  assert.deepEqual(apart.agents, { codex: START.all });
  assert.equal(isApart(apart, 'codex'), true);
  const own = withPick(apart, 'codex', PICK.thinking, false);
  assert.equal(picksFor(own, 'codex').thinking, false);
  assert.equal(picksFor(own, 'claude').thinking, true, 'the others still follow All agents');
  assert.equal(own.all.thinking, true);
  assert.deepEqual(setApart(own, 'codex', false).agents, {}, 'back to All agents: its own picks are gone');
});

test('a change on All agents reaches every agent that follows it, not one set apart', () => {
  const apart = setApart(START, 'codex', true);
  const changed = withPick(apart, ALL_AGENTS, 'under', viewUnder.everything);
  assert.deepEqual([picksFor(changed, 'claude').under, picksFor(changed, 'codex').under], [viewUnder.everything, viewUnder.failed]);
  assert.deepEqual(picksFor(withPicks(changed, 'codex', preset('minimal')), 'codex'), preset('minimal'));
  assert.equal(START.all.under, viewUnder.failed, 'the settings given are not changed in place');
});

test('picks that are missing show as Custom starts', () => {
  assert.equal(picksFor(undefined, 'claude'), DEFAULT_PICKS);
  assert.equal(picksFor({ all: START.all, agents: null }, null), START.all);
});

test('the designer has a tab for all agents and one for each agent installed that has a Chat view; none installed, no tabs', async () => {
  const { state } = await import(`${js}/store.js`);
  const { customViewHtml } = await import(`${js}/settings/customviewpick.js`);
  const tabs = () => [...customViewHtml().matchAll(/data-vd-tab="(\w+)"/g)].map(m => m[1]);
  state.profiles = [{ id: 'bash', startCommand: null }, { id: 'a', startCommand: 'claude' }, { id: 'b', startCommand: 'codex --yolo' }, { id: 'c', startCommand: 'copilot' }, { id: 'd', startCommand: 'opencode' }];
  assert.deepEqual(tabs(), [ALL_AGENTS, 'claude', 'codex', 'copilot'], 'OpenCode has no Chat view, so no tab');
  const html = customViewHtml();
  assert.deepEqual([...html.matchAll(/data-vd-pick="(\w+)"/g)].map(m => m[1]), Object.values(PICK), 'a tick for every kind of line');
  assert.equal([...html.matchAll(/checked disabled/g)].length, 2, 'your prompts and the final answer are always shown');
  assert.deepEqual([...html.matchAll(/data-vd-from="(\w+)"/g)].map(m => m[1]), PRESETS.map(p => p.id));
  state.profiles = [{ id: 'bash', startCommand: null }];
  assert.deepEqual(tabs(), []);
});
