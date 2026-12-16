// Tests for todomention.js (src/Termilly.Desktop/wwwroot/js): a To do task named in a prompt by its id ("To do task
// kmx1"), the one line at the prompt's end that tells the agent how to read and finish such tasks, and the tasks that
// todo: in the Chat view's box offers. Run with: node --test tests/js/todomention.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { mentionOf, tasksNamed, withTasksNote, withoutTasksNote, mentionsIn, TASKS_NOTE, TODO_WORD, matchingChoices } =
  await import('../../src/Termilly.Desktop/wwwroot/js/todomention.js');

test('a task is named by its id alone, and found again in a prompt', () => {
  assert.equal(mentionOf('kmx1'), 'To do task kmx1');
  assert.deepEqual(tasksNamed('do this, then implement To do task kmx1 and To do task ab2, then To do task kmx1'), ['kmx1', 'ab2']);
});

test('a prompt naming a task gets the note once, at its end; one naming none is left as it is', () => {
  const prompt = 'first this, then implement To do task kmx1 and after that the tests';
  const noted = withTasksNote(prompt);
  assert.equal(noted, `${prompt}\n\n${TASKS_NOTE}`);
  assert.equal(withTasksNote(noted), noted, 'not twice');
  assert.equal(withTasksNote('just words'), 'just words');
  assert.match(TASKS_NOTE, /get_task/);
  assert.match(TASKS_NOTE, /finish_task/);
});

test('the Chat view shows a prompt without the note', () => {
  const prompt = 'implement To do task kmx1 please';
  assert.equal(withoutTasksNote(withTasksNote(prompt)), prompt);
  assert.equal(withoutTasksNote(prompt), prompt);
});

test('the tasks a prompt names, where they stand in it, for links', () => {
  assert.deepEqual(mentionsIn('see To do task kmx1.'), [{ start: 4, end: 19, id: 'kmx1' }]);
});

test('todo: is a word anywhere in the box, at its start or after a space', () => {
  assert.equal(TODO_WORD.exec('implement todo:run')?.[2], 'run');
  assert.equal(TODO_WORD.exec('todo:')?.[2], '');
  assert.equal(TODO_WORD.exec('implement todo :run')?.[2], 'run');
  assert.equal(TODO_WORD.exec('mytodo:run'), null);
  assert.equal(TODO_WORD.exec('todo:run now'), null, 'gone once a space follows');
});

test('what is typed after todo: narrows the tasks by their text', () => {
  const choices = [{ id: 'a', text: 'Run now in a menu' }, { id: 'b', text: 'Save button', detail: 'Run · 2 of 5' }];
  assert.deepEqual(matchingChoices(/** @type {any} */ (choices), 'RUN').map(c => c.id), ['a']);
  assert.deepEqual(matchingChoices(/** @type {any} */ (choices), '').map(c => c.id), ['a', 'b']);
});
