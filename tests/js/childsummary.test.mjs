// Tests for what a done card says a child terminal did (src/Termilly.Desktop/wwwroot/js/childsummary.js).
// Run with: node --test tests/js/childsummary.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const { inOneLine } = await import('../../src/Termilly.Desktop/wwwroot/js/childsummary.js');

test('the first sentence, whole, and nothing after it', () => {
  assert.equal(inOneLine('Done: prompts can be pinned beside the chat, by button or by dragging. Choose Small card or Live in Settings.'),
    'Done: prompts can be pinned beside the chat, by button or by dragging.');
});

test('an answer that opens with only Done says what was done too', () => {
  assert.equal(inOneLine('Done.\n\nPrompts can be pinned. More here.'), 'Done. Prompts can be pinned.');
  assert.equal(inOneLine('**Done.** Prompts can be pinned. More here.'), 'Done. Prompts can be pinned.');
  assert.equal(inOneLine('Done:\n- Prompts can be pinned\n- They stay after a restart'), 'Done: Prompts can be pinned');
  assert.equal(inOneLine('## Result\n\nWhat changed:\n\n1. Prompts can be pinned'), 'What changed: Prompts can be pinned');
  assert.equal(inOneLine('Done.'), 'Done.');
  assert.equal(inOneLine(''), '');
});

test('a sentence too long for the card ends where a part of it does', () => {
  const start = 'Done: in Focus you can pin the card of a prompt sent to a new worktree to the left or right of the chat';
  assert.equal(inOneLine(`${start}, using its pin button or by dragging it there from the feed, and the app remembers the place.`), `${start}…`);
  const words = inOneLine('word '.repeat(80));
  assert.match(words, /word…$/);
  assert.ok(words.length <= 161);
});
