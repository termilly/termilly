// The model picker's commands (/model opus, /effort high) are typed into the agent's input line. The Chat view took
// those words for the user's own typing and opened the terminal at its bottom (Native, briefly, or left open with the
// keyboard in it). They're typed as the prompt box types a prompt: the drawer held shut until the agent takes them.
// Run with: node --test tests/js/modelpickerdrawer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AGENTS } from '../../src/Termilly.Desktop/wwwroot/js/agentkinds.js';
import { AGENT_KIND } from '../../src/Termilly.Desktop/wwwroot/js/constants.js';

const read = name => fs.readFileSync(new URL(`../../src/Termilly.Desktop/wwwroot/js/${name}`, import.meta.url), 'utf8');

test('the model picker types its commands with the Chat view\'s drawer held shut', () => {
  const picker = read('modelpicker.js');
  // Claude Code's "Switch model?" about the command is answered there too, the drawer still shut (modelswitchask.js).
  // Only Claude Code's model command: a question another command or agent finds on the screen is the user's own.
  assert.match(picker, /typeWithDrawerShut\(tab, next, confirmsOf\(tab, next\)\)/);
  assert.match(picker, /kind && agentKind\(kind\)\.asksToSwitchModel && commandName\(command\) === MODEL_COMMAND \? switchConfirmKey : undefined/);
  assert.deepEqual(Object.keys(AGENTS).filter(kind => AGENTS[kind].asksToSwitchModel), [AGENT_KIND.claude]);
  assert.doesNotMatch(picker, /send\(PAGE\.input/);
});

test('typing with the drawer shut holds it until the agent has taken the command', () => {
  const compact = read('compact.js');
  const body = compact.slice(compact.indexOf('export async function typeWithDrawerShut'));
  assert.match(body, /c\.sendingNow = \(c\.sendingNow \?\? 0\) \+ 1/);
  assert.match(body.slice(0, body.indexOf('\n}\n')), /doneWhenTaken\(tab, confirms\)/);
});

// Codex's "/model <model>" changes the session only ("for this session only"), so every new Codex started at its
// default model and effort. A pick is also handed to the host, which saves it where Codex's own /model list does.
test('a Codex pick on this computer is kept for new sessions, a model\'s and an effort\'s alike', () => {
  const picker = read('modelpicker.js');
  const pick = picker.slice(picker.indexOf('function codexPick('), picker.indexOf('async function typeCodexModel('));
  assert.match(pick, /if \(!isRemoteAgent\(tab\)\) keepCodexPick\(model\.slug, effort\)/);
  assert.match(picker, /typeModel\(tab, model\.slug, model\.name, codexPick\(tab, model, level\)\)/);
  assert.match(picker.slice(picker.indexOf('function typeCodexEffort(')), /const options = codexPick\(tab, model, level\)/);
  assert.match(read('codexmodels.js'), /keepCodexPick = \(model, effort\) => send\(PAGE\.codexModelPicked, \{ model, effort \}\)/);
});
