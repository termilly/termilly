// Tests for the compact view's message line (js/compactcomposer.js): hints, and one button that sends, or stops the
// agent while it works and nothing is typed; a message typed meanwhile says it waits.
// Run with: node --test tests/js/compactcomposer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './domstub.mjs';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { COMPOSER_HTML, stopsNow, showSendOrStop, stopsShown } = await import(`${js}/compactcomposer.js`);

/** A view whose box holds the given text. */
function view(text) {
  const el = globalThis.document.createElement('div');
  el.querySelector('.cv-input').value = text;
  return el;
}

test('the line has the box, four small buttons (/, @, saved prompts, copy) and one button with both arrow and stop', () => {
  assert.match(COMPOSER_HTML, /class="cv-input"/);
  assert.match(COMPOSER_HTML, /data-cv-tool="command" data-key="\/"[^>]*><svg[\s\S]*?<\/button>\s*<button[^>]*data-cv-tool="file" data-key="@"[^>]*><svg/, 'drawn like the other two, each naming the key it types');
  assert.match(COMPOSER_HTML, /class="cv-tools"[\s\S]*data-cv-tool="file"[\s\S]*data-cv-tool="prompts"[^>]*>\s*<svg[\s\S]*data-cv-tool="copy"[^>]*>\s*<svg[\s\S]*class="cv-send"/);
  assert.match(COMPOSER_HTML, /class="cv-send"[^>]*>.*<svg.*<svg/s);
});

test('the row under the box: the tools at the left; where the agent works, its permission mode and Send at the right', () => {
  const row = COMPOSER_HTML.slice(COMPOSER_HTML.indexOf('class="cv-row"'));
  const order = ['command', 'file', 'prompts', 'copy', 'cv-gap', 'where', 'mode', 'cv-send'].map(name => row.search(new RegExp(`data-cv-tool="${name}"|class="${name}"`)));
  assert.ok(order.every(at => at > 0), String(order));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('the button stops only while the agent works and nothing (but spaces) is typed', () => {
  assert.equal(stopsNow('', true), true);
  assert.equal(stopsNow('  ', true), true);
  assert.equal(stopsNow('next', true), false);
  assert.equal(stopsNow('', false), false);
});

test('working and empty: Stop; typed meanwhile: Send, and it says it waits; idle: Send, no note', () => {
  const empty = view('');
  showSendOrStop(empty, 'Claude', true);
  assert.equal(empty.querySelector('.cv-send').classList.contains('stops'), true);
  assert.equal(empty.querySelector('.cv-send').title, 'Stop (Esc)');
  assert.equal(empty.querySelector('.cv-queued').hidden, true);
  const typed = view('also the Linux build');
  showSendOrStop(typed, 'Codex', true);
  assert.equal(typed.querySelector('.cv-send').classList.contains('stops'), false);
  assert.equal(typed.querySelector('.cv-queued').hidden, false);
  assert.equal(typed.querySelector('.cv-queued').textContent, 'Sends when Codex finishes');
  const idle = view('hello');
  showSendOrStop(idle, 'Claude', false);
  assert.equal(idle.querySelector('.cv-queued').hidden, true);
  assert.match(idle.querySelector('.cv-send').title, /^Send/);
});

test('a click stops only when the button shows Stop, not on what the agent is doing that instant', () => {
  const el = view('');
  showSendOrStop(el, 'Claude', false);
  assert.equal(stopsShown(el), false); // the agent may have started meanwhile: still a Send click, which sends nothing
  showSendOrStop(el, 'Claude', true);
  assert.equal(stopsShown(el), true);
});

test("the box takes the keyboard as the view first shows, only from its own pane's terminal and with no drawer open", async () => {
  const { takesKeyboardOnShow } = await import(`${js}/compactcomposer.js`);
  assert.equal(takesKeyboardOnShow({ appearing: true, paneHasKeyboard: true, drawerOpen: false }), true);
  assert.equal(takesKeyboardOnShow({ appearing: true, paneHasKeyboard: false, drawerOpen: false }), false); // another pane's typing stays there
  assert.equal(takesKeyboardOnShow({ appearing: true, paneHasKeyboard: true, drawerOpen: true }), false); // the drawer's keys go to the terminal
  assert.equal(takesKeyboardOnShow({ appearing: false, paneHasKeyboard: true, drawerOpen: false }), false); // already showing: focus left as it is
});

test('a click in the Chat gives the box the keyboard, unless it selected text, hit a control or the drawer is open', async () => {
  const { clickTakesBox } = await import(`${js}/compactcomposer.js`);
  assert.equal(clickTakesBox({ selecting: false, onControl: false, drawerOpen: false }), true); // a click in the feed
  assert.equal(clickTakesBox({ selecting: true, onControl: false, drawerOpen: false }), false); // text being selected stays selected
  assert.equal(clickTakesBox({ selecting: false, onControl: true, drawerOpen: false }), false); // a button, link or field keeps its click
  assert.equal(clickTakesBox({ selecting: false, onControl: false, drawerOpen: true }), false); // the drawer's keys go to the terminal
});
