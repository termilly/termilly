// Tests for a background task's preview (src/Termilly.Desktop/wwwroot/js/taskbody.js) over its output's window
// (js/taskfeed.js): reading back, then Back to latest, which goes to the end wherever the user had scrolled.
// Run with: node --test tests/js/taskbody.test.mjs
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

/** What the page sends the host. */
const sent = [];
// Just enough of a page for the modules to load (as tests/js/tasklist.test.mjs).
globalThis.window = { addEventListener() {}, external: { receiveMessage() {}, sendMessage: text => sent.push(JSON.parse(text)) } };
globalThis.document = {
  documentElement: { dataset: {} }, hasFocus: () => true, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.addEventListener = () => {};
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });

const js = '../../src/Termilly.Desktop/wwwroot/js/';
const { mountTaskBody } = await import(`${js}taskbody.js`);
const { receiveFromHost } = await import(`${js}host.js`);
const { MAX_TEXT } = await import(`${js}taskfeed.js`);
const { TASK_KIND } = await import(`${js}tasklist.js`);
const { PAGE, HOST } = await import(`${js}protocol.js`);
const { TASK_STATE } = await import(`${js}constants.js`);

/** How tall the output shows: a character a pixel, which is all scrolling needs here. */
const VIEW_HEIGHT = 100;

/** An element as the preview uses it: its text, classes, scrolling and clicks. */
class FakeElement {
  text = '';
  hidden = false;
  top = 0;
  clientHeight = VIEW_HEIGHT;
  classes = new Set();
  clicks = [];
  classList = {
    add: name => this.classes.add(name),
    remove: name => this.classes.delete(name),
    contains: name => this.classes.has(name),
    toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)),
  };
  get textContent() { return this.text; }
  set textContent(value) { this.text = String(value); this.scrollTop = this.top; }
  append(text) { this.text += text; }
  prepend(text) { this.text = text + this.text; }
  get scrollHeight() { return this.text.length; }
  get scrollTop() { return this.top; }
  set scrollTop(value) { this.top = Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight)); }
  addEventListener(type, listener) { if (type === 'click') this.clicks.push(listener); }
  click() { for (const listener of this.clicks) listener(); }
}

/** A task preview mounted on fake elements: its output and its two buttons. */
function mount(path) {
  const parts = { '.task-output': new FakeElement(), '.task-paging': new FakeElement(), '.task-earlier': new FakeElement(), '.task-latest': new FakeElement() };
  const find = selector => parts[selector] ?? null;
  parts['.task-paging'].querySelector = find;
  const el = Object.assign(new FakeElement(), { querySelector: find, set innerHTML(_) {} });
  const body = mountTaskBody(/** @type {any} */ (el), /** @type {any} */ ({
    kind: TASK_KIND.task, state: TASK_STATE.running, task: { id: 'b1', command: 'npm run dev', outputFile: path, state: TASK_STATE.running },
  }));
  return { out: parts['.task-output'], earlier: parts['.task-earlier'], latest: parts['.task-latest'], body };
}

const atBottom = out => out.scrollTop === out.scrollHeight - out.clientHeight;
const lastSent = type => sent.filter(m => m.type === type).at(-1);

test('Back to latest goes to the end, though the user had scrolled to the top, and follows what comes after', () => {
  const path = 'C:/tmp/claude/p/s/tasks/latest.output';
  const { out, earlier, latest, body } = mount(path);
  const endAt = 5_000_000;
  receiveFromHost({ type: HOST.agentTaskOutput, path, text: `${'a'.repeat(MAX_TEXT - 10)}\n`, reset: true, at: endAt });
  assert.ok(atBottom(out));
  assert.equal(earlier.hidden, false);

  earlier.click();
  assert.equal(lastSent(PAGE.agentTaskOutputEarlier).before, endAt);
  receiveFromHost({ type: HOST.agentTaskOutputEarlier, path, text: `${'b'.repeat(endAt - 1)}\n`, at: 0, before: endAt });
  assert.ok(out.textContent.startsWith('b'));
  assert.equal(latest.hidden, false);

  out.scrollTop = 0;
  latest.click();
  assert.ok(lastSent(PAGE.agentTaskOutputLatest));
  // The end comes in pieces, each taller than the view.
  const piece = `${'c'.repeat(VIEW_HEIGHT * 3)}\n`;
  receiveFromHost({ type: HOST.agentTaskOutput, path, text: `the end\n${piece}`, reset: true, at: 30_000_000 });
  assert.ok(atBottom(out));
  receiveFromHost({ type: HOST.agentTaskOutput, path, text: piece, reset: false, at: 30_000_309 });
  assert.ok(out.textContent.startsWith('the end\n'));
  assert.ok(atBottom(out));
  assert.equal(latest.hidden, true);

  receiveFromHost({ type: HOST.agentTaskOutput, path, text: 'live line\n', reset: false, at: 30_000_610 });
  assert.ok(out.textContent.endsWith('live line\n'));
  assert.ok(atBottom(out));
  body.dispose();
});

test("a task read only as it ends (no output file): its last line once ended, and no waiting text when it said nothing", () => {
  const out = new FakeElement();
  const el = Object.assign(new FakeElement(), { querySelector: selector => (selector === '.task-output' ? out : null), set innerHTML(_) {} });
  const item = state => ({ kind: TASK_KIND.task, state, task: { id: 'c1', command: 'codex review', state } });
  const body = mountTaskBody(/** @type {any} */ (el), /** @type {any} */ (item(TASK_STATE.running)));
  assert.equal(out.textContent, 'Its output shows when it ends.');
  body.update(/** @type {any} */ (item(TASK_STATE.running)));
  assert.equal(out.textContent, 'Its output shows when it ends.');
  // It ended without a word: the waiting text goes.
  body.update(/** @type {any} */ (item(TASK_STATE.done)));
  assert.equal(out.textContent, '');
  assert.equal(out.classes.has('empty'), true);
  const ended = item(TASK_STATE.done);
  ended.task.lastLine = 'No findings';
  body.update(/** @type {any} */ (ended));
  assert.equal(out.textContent, 'No findings');
  assert.equal(out.classes.has('empty'), false);
});
