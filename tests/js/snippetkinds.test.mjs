import test from 'node:test';
import assert from 'node:assert/strict';
import { leftOutNote, SNIPPET_KIND } from '../../src/Termilly.Desktop/wwwroot/js/snippetkinds.js';

const command = { kind: null };
const prompt = { kind: SNIPPET_KIND.prompt };

test('a list of prompts says how many commands it leaves out', () => {
  assert.equal(leftOutNote(SNIPPET_KIND.prompt, [command, prompt, command]), '2 commands are hidden: an agent’s terminal lists prompts only.');
  assert.equal(leftOutNote(SNIPPET_KIND.prompt, [command]), '1 command is hidden: an agent’s terminal lists prompts only.');
});

test('nothing is said when no command is left out', () => {
  assert.equal(leftOutNote(SNIPPET_KIND.prompt, [prompt]), null);
  assert.equal(leftOutNote(SNIPPET_KIND.command, [command, prompt]), null);
});
