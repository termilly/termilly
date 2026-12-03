// Tests for the Notepad's Markdown formatting (src/Termilly.Desktop/wwwroot/js/markdownedit.js): every format row
// command on and off, over one line and several, Enter in lists, and the least change a text box types.
// Run with: node --test tests/js/markdownedit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, setHeading, headingLevelAt, headingLevelOf, MIXED_HEADINGS, continueList, changeOf, MD_COMMAND, HEADING_LEVELS, PARAGRAPH, headingPicked } from '../../src/Termilly.Desktop/wwwroot/js/markdownedit.js';

// A page written with its selection marked: « where it starts, » where it ends (both together: the caret).
const OPEN = '«';
const CLOSE = '»';
/** @param {string} marked */
function page(marked) {
  const start = marked.indexOf(OPEN);
  const end = marked.indexOf(CLOSE) - 1;
  return { text: marked.replace(OPEN, '').replace(CLOSE, ''), start, end };
}
/** @param {{ text: string, selectionStart: number, selectionEnd: number }} edit */
const marked = edit => edit.text.slice(0, edit.selectionStart) + OPEN + edit.text.slice(edit.selectionStart, edit.selectionEnd)
  + CLOSE + edit.text.slice(edit.selectionEnd);
/** @param {string} before @param {string} command */
function run(before, command) {
  const { text, start, end } = page(before);
  return marked(applyCommand(text, start, end, /** @type {any} */ (command)));
}
/** A command run twice gives the page back. @param {string} before @param {string} command */
const roundTrip = (before, command) => run(run(before, command), command);

// ---- Bold, italic, strikethrough, inline code ----

test('bold wraps the selection and keeps it selected', () => {
  assert.equal(run('a «word» b', MD_COMMAND.bold), 'a **«word»** b');
});

test('bold again takes it off, selected inside or with its marks', () => {
  assert.equal(run('a **«word»** b', MD_COMMAND.bold), 'a «word» b');
  assert.equal(run('a «**word**» b', MD_COMMAND.bold), 'a «word» b');
});

test('bold with no selection puts the caret between new marks, and again takes them away', () => {
  assert.equal(run('a «»b', MD_COMMAND.bold), 'a **«»**b');
  assert.equal(roundTrip('a «»b', MD_COMMAND.bold), 'a «»b');
});

test('bold leaves the spaces at a selection edge outside', () => {
  assert.equal(run('a« word »b', MD_COMMAND.bold), 'a **«word»** b');
});

test('italic and bold tell their stars apart', () => {
  assert.equal(run('**«word»**', MD_COMMAND.italic), '***«word»***');
  assert.equal(run('***«word»***', MD_COMMAND.italic), '**«word»**');
  assert.equal(run('*«word»*', MD_COMMAND.bold), '***«word»***');
  assert.equal(run('***«word»***', MD_COMMAND.bold), '*«word»*');
  assert.equal(run('*«word»*', MD_COMMAND.italic), '«word»');
});

test('strikethrough and inline code toggle', () => {
  assert.equal(run('«gone»', MD_COMMAND.strike), '~~«gone»~~');
  assert.equal(roundTrip('«gone»', MD_COMMAND.strike), '«gone»');
  assert.equal(run('run «ls»', MD_COMMAND.code), 'run `«ls»`');
  assert.equal(roundTrip('run «ls»', MD_COMMAND.code), 'run «ls»');
});

test('inline code uses more backticks than the code has, and comes off whole', () => {
  assert.equal(run('«echo `date` now»', MD_COMMAND.code), '``«echo `date` now»``');
  assert.equal(roundTrip('«echo `date` now»', MD_COMMAND.code), '«echo `date` now»');
  assert.equal(run('«``echo `date` now``»', MD_COMMAND.code), '«echo `date` now»');
});

test('inline code that starts or ends with a backtick gets a space inside each end', () => {
  assert.equal(run('«x`»', MD_COMMAND.code), '`` «x`» ``');
  assert.equal(roundTrip('«x`»', MD_COMMAND.code), '«x`»');
  assert.equal(run('«`` x` ``»', MD_COMMAND.code), '«x`»');
  // A selection that is a code span already is taken as that span.
  assert.equal(run('«`x`»', MD_COMMAND.code), '«x»');
});

test('a selection over several code spans is not one span: it is wrapped whole, and comes back', () => {
  assert.equal(run('«`a` and `b`»', MD_COMMAND.code), '`` «`a` and `b`» ``');
  assert.equal(roundTrip('«`a` and `b`»', MD_COMMAND.code), '«`a` and `b`»');
  assert.equal(run('x «`a` and `b`» y', MD_COMMAND.code), 'x `` «`a` and `b`» `` y');
});

test('inline code with no selection, and over several lines', () => {
  assert.equal(roundTrip('a «»b', MD_COMMAND.code), 'a «»b');
  assert.equal(run('«ls\ncat `f`»', MD_COMMAND.code), '«`ls`\n`` cat `f` ``»');
  assert.equal(roundTrip('«ls\ncat `f`»', MD_COMMAND.code), '«ls\ncat `f`»');
});

test('marks of separate spans are not taken for one span', () => {
  assert.equal(run('«**a** and **b**»', MD_COMMAND.bold), '**«**a** and **b**»**');
  assert.equal(run('**a**«and»**b**', MD_COMMAND.bold), '**a****«and»****b**');
  assert.equal(run('«*a* and *b*»', MD_COMMAND.italic), '*«*a* and *b*»*');
  assert.equal(run('«**a** and **b**\n**c** and **d**»', MD_COMMAND.bold), '«****a** and **b****\n****c** and **d****»');
});

test('a list item\'s own star is no emphasis', () => {
  assert.equal(run('* *«item»*', MD_COMMAND.italic), '* «item»');
  assert.equal(run('* «item»', MD_COMMAND.italic), '* *«item»*');
  assert.equal(run('- *a* and *«b»*', MD_COMMAND.italic), '- *a* and «b»');
});

test('backticks with no closer are plain text, and a span after them still comes off', () => {
  assert.equal(run('a `` b `«code»`', MD_COMMAND.code), 'a `` b «code»');
  assert.equal(run('a `` b «`code`»', MD_COMMAND.code), 'a `` b «code»');
});

test('an escaped star is plain text, not a mark to pair', () => {
  assert.equal(run('literal \\* then *«item»*', MD_COMMAND.italic), 'literal \\* then «item»');
  assert.equal(run('literal \\** then **«item»**', MD_COMMAND.bold), 'literal \\** then «item»');
});

test('a backslash inside a code span is code, not an escape', () => {
  assert.equal(run('`a\\` then `«item»`', MD_COMMAND.code), '`a\\` then «item»');
  assert.equal(run('\\` then `«item»`', MD_COMMAND.code), '\\` then «item»');
});

test('one code span over two lines comes off whole', () => {
  assert.equal(run('`«one\ntwo»`', MD_COMMAND.code), '«one\ntwo»');
  assert.equal(run('«`one\ntwo`»', MD_COMMAND.code), '«one\ntwo»');
});

test('inline code between two spans keeps both spans', () => {
  assert.equal(run('`a` «and» `b`', MD_COMMAND.code), '`a` `«and»` `b`');
  assert.equal(roundTrip('`a` «and» `b`', MD_COMMAND.code), '`a` «and» `b`');
  assert.equal(run('`a` `«and»` `b`', MD_COMMAND.code), '`a` «and» `b`');
});

test('over several lines each line is wrapped on its own, blank lines left alone', () => {
  assert.equal(run('«one\n\ntwo»', MD_COMMAND.bold), '«**one**\n\n**two**»');
  assert.equal(run('«**one**\n\n**two**»', MD_COMMAND.bold), '«one\n\ntwo»');
});

test('over several lines, a part of them wrapped already gets all wrapped', () => {
  assert.equal(run('«**one**\ntwo»', MD_COMMAND.italic), '«***one***\n*two*»');
});

test('over several lines, italic on bold lines adds italic and keeps the bold', () => {
  assert.equal(run('«**one**\n**two**»', MD_COMMAND.italic), '«***one***\n***two***»');
});

test('over several lines, a mark goes only on the lines that lack it', () => {
  assert.equal(run('«**one**\ntwo»', MD_COMMAND.bold), '«**one**\n**two**»');
  assert.equal(run('«**one**\n**two**»', MD_COMMAND.bold), '«one\ntwo»');
});

test('over several lines, marks just outside the selected parts count, and come off', () => {
  assert.equal(run('**«one**\n**two»**', MD_COMMAND.bold), '«one\ntwo»');
  assert.equal(run('*«one*\n*two»*', MD_COMMAND.italic), '«one\ntwo»');
  assert.equal(run('**«one**\ntwo»', MD_COMMAND.bold), '**«one**\n**two**»');
});

// ---- The first line ----

test('a command on an empty first line, ahead of a line feed, changes that line only', () => {
  assert.equal(run('«»\nabc', MD_COMMAND.bullets), '- «»\nabc');
  assert.equal(run('«»\nabc', MD_COMMAND.quote), '> «»\nabc');
});

// ---- Links ----

test('a link takes the selection as its text and selects the address to type', () => {
  assert.equal(run('see «docs» here', MD_COMMAND.link), 'see [docs](«url») here');
});

test('a selected address becomes the address, the caret in the text', () => {
  assert.equal(run('«https://termilly.com»', MD_COMMAND.link), '[«»](https://termilly.com)');
});

test('a whole link selected goes back to its text', () => {
  assert.equal(run('see «[docs](https://x.y)» here', MD_COMMAND.link), 'see «docs» here');
});

test('a link with no selection starts empty', () => {
  assert.equal(run('«»', MD_COMMAND.link), '[](«url»)');
});

// ---- Headings ----

/** @param {string} before @param {number} level */
const heading = (before, level) => {
  const { text, start, end } = page(before);
  return marked(setHeading(text, start, end, level));
};

test('a heading level is set on the caret line, the caret moving with its text', () => {
  assert.equal(heading('Ti«»tle', 2), '## Ti«»tle');
  assert.equal(heading('# Ti«»tle', 3), '### Ti«»tle');
  assert.equal(heading('## Ti«»tle', 0), 'Ti«»tle');
});

test('a heading over several lines sets each, blank lines left', () => {
  assert.equal(heading('«one\n\n# two»', 1), '«# one\n\n# two»');
});

test('the heading level is read from the caret line', () => {
  assert.equal(headingLevelAt('a\n### b\nc', 4), 3);
  assert.equal(headingLevelAt('a\n### b\nc', 0), 0);
  assert.equal(headingLevelAt('#hashtag', 1), 0);
});

test('the heading buttons are H1 to H4; one pressed again turns its lines back to paragraphs', () => {
  assert.deepEqual(HEADING_LEVELS, [1, 2, 3, 4]);
  assert.equal(headingPicked(PARAGRAPH, 2), 2);
  assert.equal(headingPicked(3, 2), 2);
  assert.equal(headingPicked(MIXED_HEADINGS, 2), 2);
  assert.equal(headingPicked(2, 2), PARAGRAPH);
});

test('the heading level of a selection is mixed when its lines differ', () => {
  assert.equal(headingLevelOf('plain\n# heading', 0, 15), MIXED_HEADINGS);
  assert.equal(headingLevelOf('## a\n\n## b', 0, 11), 2);
  assert.equal(headingLevelOf('\nabc', 0, 0), 0);
});

// ---- Lists and quotes ----

test('a bulleted list on each selected line, and off again', () => {
  assert.equal(run('«one\ntwo»', MD_COMMAND.bullets), '«- one\n- two»');
  assert.equal(roundTrip('«one\ntwo»', MD_COMMAND.bullets), '«one\ntwo»');
});

test('a numbered list counts from one', () => {
  assert.equal(run('«one\ntwo\nthree»', MD_COMMAND.numbered), '«1. one\n2. two\n3. three»');
  assert.equal(roundTrip('«one\ntwo»', MD_COMMAND.numbered), '«one\ntwo»');
});

test('a task list, and a list of another kind changing kind', () => {
  assert.equal(run('«one\n- two»', MD_COMMAND.tasks), '«- [ ] one\n- [ ] two»');
  assert.equal(run('«- [x] one\n- [ ] two»', MD_COMMAND.tasks), '«one\ntwo»');
  assert.equal(run('«- one\n- two»', MD_COMMAND.numbered), '«1. one\n2. two»');
  assert.equal(run('«1. one\n2. two»', MD_COMMAND.bullets), '«- one\n- two»');
});

test('a list on a mixed selection keeps the items it has, a ticked task staying ticked', () => {
  assert.equal(run('«- [x] done\npending»', MD_COMMAND.tasks), '«- [x] done\n- [ ] pending»');
  assert.equal(run('«* one\ntwo»', MD_COMMAND.bullets), '«* one\n- two»');
  assert.equal(run('«3. one\ntwo»', MD_COMMAND.numbered), '«1. one\n2. two»');
});

test('list marks with more spaces after them are still recognized', () => {
  assert.equal(run('«-  [x] done\npending»', MD_COMMAND.tasks), '«-  [x] done\n- [ ] pending»');
  assert.equal(run('«-   one\n1.  two»', MD_COMMAND.bullets), '«-   one\n- two»');
  assert.equal(run('«-  [ ] a\n-  [x] b»', MD_COMMAND.tasks), '«a\nb»');
});

test('a list keeps indents and skips blank lines among several', () => {
  assert.equal(run('«  one\n\n  two»', MD_COMMAND.bullets), '«  - one\n\n  - two»');
});

test('a list on the caret line moves the caret with its text', () => {
  assert.equal(run('wo«»rd', MD_COMMAND.bullets), '- wo«»rd');
  assert.equal(run('- wo«»rd', MD_COMMAND.bullets), 'wo«»rd');
});

test('a selection ending at the next line start leaves that line out', () => {
  assert.equal(run('«one\n»two', MD_COMMAND.bullets), '«- one»\ntwo');
});

test('a quote on each line, blank lines inside it marked, and off again', () => {
  assert.equal(run('«one\n\ntwo»', MD_COMMAND.quote), '«> one\n>\n> two»');
  assert.equal(run('«> one\n>\n> two»', MD_COMMAND.quote), '«one\n\ntwo»');
});

test('a quote on a mixed selection keeps quoted lines at their depth', () => {
  assert.equal(run('«> quoted\nplain»', MD_COMMAND.quote), '«> quoted\n> plain»');
  assert.equal(run('«> > deep\nplain»', MD_COMMAND.quote), '«> > deep\n> plain»');
});

// ---- Blocks ----

test('a code block fences the selected lines, and off again', () => {
  assert.equal(run('a\n\n«dotnet build»\n\nb', MD_COMMAND.codeBlock), 'a\n\n```\n«dotnet build»\n```\n\nb');
  assert.equal(run('a\n\n```\n«dotnet build»\n```\n\nb', MD_COMMAND.codeBlock), 'a\n\n«dotnet build»\n\nb');
  assert.equal(run('«```\ndotnet build\n```»', MD_COMMAND.codeBlock), '«dotnet build»');
});

test('two code blocks with text between them are not one block', () => {
  const blocks = '```\na\n```\nprose\n```\nb\n```';
  // Wrapped whole in a longer fence, so theirs stay code; and off again.
  assert.equal(run(`«${blocks}»`, MD_COMMAND.codeBlock), `\`\`\`\`\n«${blocks}»\n\`\`\`\`\n`);
  assert.equal(run(`«\`\`\`\`\n${blocks}\n\`\`\`\`»`, MD_COMMAND.codeBlock), `«${blocks}»`);
  assert.equal(run('```\na\n```\n«prose»\n```\nb\n```', MD_COMMAND.codeBlock), '```\na\n```\n\n```\n«prose»\n```\n\n```\nb\n```');
});

test('backtick lines inside a ~~~ block are its text, not fences', () => {
  // The whole inside selected: the ~~~ block comes off, its backtick lines stay.
  assert.equal(run('~~~\n«```\nliteral backticks\n```»\n~~~', MD_COMMAND.codeBlock), '«```\nliteral backticks\n```»');
  // Its middle line selected: the backtick lines around it aren't its fences; the ~~~ ones come off.
  assert.equal(run('~~~\n```\n«literal backticks»\n```\n~~~', MD_COMMAND.codeBlock), '```\n«literal backticks»\n```');
});

test('taking the fences off with the body\'s last line feed selected keeps the selection on the body', () => {
  assert.equal(run('~~~\n«code\n»~~~', MD_COMMAND.codeBlock), '«code»');
  assert.equal(run('~~~\n«code\n»~~~\n\nprose', MD_COMMAND.codeBlock), '«code»\n\nprose');
  assert.equal(run('```\n«one\ntwo\n»```\nprose', MD_COMMAND.codeBlock), '«one\ntwo»\nprose');
});

test('backticks indented four spaces are no fence', () => {
  assert.equal(run('«    ```\n    code\n    ```»', MD_COMMAND.codeBlock), '```\n«    ```\n    code\n    ```»\n```\n');
  assert.equal(run('   ```\n«code»\n   ```', MD_COMMAND.codeBlock), '«code»');
});

test('taking off a fence on a list item\'s own line keeps the item', () => {
  assert.equal(run('10. ```js\n«    - literal»\n    ```', MD_COMMAND.codeBlock), '10.\n«    - literal»');
  assert.equal(run('«10. ```js\n    - literal\n    ```»', MD_COMMAND.codeBlock), '10.\n«    - literal»');
  assert.equal(run('> ```\n«> code»\n> ```\nafter', MD_COMMAND.codeBlock), '>\n«> code»\n>\nafter');
  assert.equal(run('- [ ] ```js\n«  - literal»\n  ```', MD_COMMAND.codeBlock), '- [ ]\n«  - literal»');
});

test('a caret or part of the code in a block takes its fences off', () => {
  assert.equal(run('```\nfir«»st\nsecond\n```', MD_COMMAND.codeBlock), 'fir«»st\nsecond');
  assert.equal(run('a\n\n```\nfirst\nsec«ond»\n```\n\nb', MD_COMMAND.codeBlock), 'a\n\nfirst\nsec«ond»\n\nb');
});

test('Enter on a fence line opening a block in a task item adds no item', () => {
  assert.equal(enter('- [ ] ```js«»\n  code\n  ```'), null);
  assert.equal(enter('- [ ] ```js«»'), null);
});

test('a code block on an empty line puts the caret inside it', () => {
  assert.equal(run('«»', MD_COMMAND.codeBlock), '```\n«»\n```\n');
});

test('a code block over several lines keeps them together', () => {
  assert.equal(run('«one\ntwo»', MD_COMMAND.codeBlock), '```\n«one\ntwo»\n```\n');
});

test('a table goes on lines of its own, its first header selected', () => {
  assert.equal(run('text«»', MD_COMMAND.table),
    'text\n\n| «Column 1» | Column 2 |\n| -------- | -------- |\n|          |          |\n');
});

test('a rule gets a blank line above (so the line before stays a paragraph) and the caret after it', () => {
  assert.equal(run('text«»\nmore', MD_COMMAND.rule), 'text\n\n---\n«»\nmore');
  assert.equal(run('«»', MD_COMMAND.rule), '---\n«»');
});

// ---- Enter in lists ----

/** @param {string} before */
const enter = before => {
  const { text, start, end } = page(before);
  const edit = continueList(text, start, end);
  return edit && marked(edit);
};

test('Enter in a list starts the next item', () => {
  assert.equal(enter('- one«»'), '- one\n- «»');
  assert.equal(enter('  * one«»'), '  * one\n  * «»');
  assert.equal(enter('9. one«»'), '9. one\n10. «»');
  assert.equal(enter('- [x] done«»'), '- [x] done\n- [ ] «»');
  assert.equal(enter('> said«»'), '> said\n> «»');
});

test('Enter mid-item moves the rest to the next item', () => {
  assert.equal(enter('- on«»e'), '- on\n- «»e');
});

test('Enter on an empty item ends the list', () => {
  assert.equal(enter('- one\n- «»'), '- one\n«»');
  assert.equal(enter('- one\n- [ ] «»'), '- one\n«»');
});

test('Enter in a code block is a plain line feed, list or quote marks there being code', () => {
  assert.equal(enter('```js\n- literal«»\n```'), null);
  assert.equal(enter('~~~\n> literal«»'), null);
  assert.equal(enter('```\ncode\n```\n- item«»'), '```\ncode\n```\n- item\n- «»');
});

test('Enter in a code block inside a list item is a plain line feed', () => {
  assert.equal(enter('10. item\n\n    ```js\n    - literal«»\n    ```'), null);
  assert.equal(enter('- item\n  ```\n  > code«»\n  ```'), null);
  // Out of the item again, four spaces are no fence: the list goes on.
  assert.equal(enter('text\n    ```\n- item«»'), 'text\n    ```\n- item\n- «»');
});

test('a code block in a list item ends with the item', () => {
  assert.equal(enter('10. item\n    ```js\n    - literal\n- next«»'), '10. item\n    ```js\n    - literal\n- next\n- «»');
});

test('a fence on a list item\'s own line opens a code block', () => {
  assert.equal(enter('10. ```js\n    - literal«»\n    ```'), null);
});

test('a fence inside a quote opens a code block there, ending with the quote', () => {
  assert.equal(enter('> ```js\n> - literal«»\n> ```'), null);
  assert.equal(enter('> ```js\n> code\n\n- item«»'), '> ```js\n> code\n\n- item\n- «»');
});

test('a fence in a quote inside a list item opens a code block there', () => {
  assert.equal(enter('- > ```js\n  > - literal«»\n  > ```'), null);
});

test('a fence on a task item\'s line opens a code block, its lines indented from the bullet', () => {
  assert.equal(enter('- [ ] ```js\n  - literal«»\n  ```'), null);
  assert.equal(enter('- [ ] ```js\n  code\n  ```\n- [ ] next«»'), '- [ ] ```js\n  code\n  ```\n- [ ] next\n- [ ] «»');
});

test('Enter outside a list, or before its mark, is a plain line feed', () => {
  assert.equal(enter('plain«»'), null);
  assert.equal(enter('«»- one'), null);
});

// ---- The change a text box types ----

test('the change is only what differs', () => {
  assert.deepEqual(changeOf('a word b', 'a word'), { from: 6, to: 8, insert: '' });
  assert.deepEqual(changeOf('a b', 'a **b'), { from: 2, to: 2, insert: '**' });
  assert.deepEqual(changeOf('a **word** b', 'a word b'), { from: 2, to: 10, insert: 'word' });
  assert.deepEqual(changeOf('one\ntwo', '- one\n- two'), { from: 0, to: 4, insert: '- one\n- ' });
  assert.deepEqual(changeOf('same', 'same'), { from: 4, to: 4, insert: '' });
});

test('the change applied gives the new text', () => {
  const before = '***x***';
  const after = '*x*';
  const { from, to, insert } = changeOf(before, after);
  assert.equal(before.slice(0, from) + insert + before.slice(to), after);
});
