// Tests for issuemention.js (src/Termilly.Desktop/wwwroot/js): the gitissue: word in the Chat view's box, and how an
// issue is listed and put into the prompt. Run with: node --test tests/js/issuemention.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ISSUE_WORD, issueChoice, issueMentionOf } = await import('../../src/Termilly.Desktop/wwwroot/js/issuemention.js');
const { matchingChoices } = await import('../../src/Termilly.Desktop/wwwroot/js/todomention.js');

const ISSUE = { number: 12, title: 'Save button greyed out', url: 'https://github.com/o/r/issues/12', author: 'ana', labels: [{ name: 'bug' }] };

test('gitissue: is a word anywhere in the box, at its start or after a space', () => {
  assert.equal(ISSUE_WORD.exec('fix gitissue:save')?.[2], 'save');
  assert.equal(ISSUE_WORD.exec('gitissue:')?.[2], '');
  assert.equal(ISSUE_WORD.exec('fix GitIssue :12')?.[2], '12');
  assert.equal(ISSUE_WORD.exec('mygitissue:x'), null);
  assert.equal(ISSUE_WORD.exec('gitissue:x now'), null, 'gone once a space follows');
});

test('an issue is listed by number and title, with its author and labels', () => {
  assert.deepEqual(issueChoice(/** @type {any} */ (ISSUE)),
    { text: '#12 Save button greyed out', detail: 'ana', value: 'GitHub issue #12 (https://github.com/o/r/issues/12)', tags: ['bug'] });
  assert.equal(issueMentionOf(ISSUE), 'GitHub issue #12 (https://github.com/o/r/issues/12)');
});

test('what is typed after gitissue: narrows by number or title', () => {
  const choices = [issueChoice(/** @type {any} */ (ISSUE)), issueChoice(/** @type {any} */ ({ ...ISSUE, number: 7, title: 'Crash', labels: [] }))];
  assert.deepEqual(matchingChoices(choices, '#7').map(c => c.text), ['#7 Crash']);
  assert.deepEqual(matchingChoices(choices, 'save').map(c => c.text), ['#12 Save button greyed out']);
});
