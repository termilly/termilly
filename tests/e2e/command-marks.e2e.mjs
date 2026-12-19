// A finished command's mark in the margin sits on its prompt's line, also when the prompt starts with an empty line
// (Starship's add_newline, as in Omarchy). Run with: npm run e2e (on Linux, under Xvfb).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

/** OSC 133 marks as a shell's integration sends them. */
const MARK = { prompt: '\x1b]133;A\x07', input: '\x1b]133;B\x07', run: '\x1b]133;C\x07', ended: code => `\x1b]133;D;${code}\x07` };

let app;
let failed = false;

/** A test that marks the run failed (with a screenshot of the moment) when it throws. @param {string} name @param {() => Promise<void>} run */
const step = (name, run) => test(name, async () => {
  try {
    await run();
  } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

before(async () => {
  app = await startApp({ name: 'command-marks' });
  await app.waitFor('.pane .xterm');
});

after(async () => { await app?.stop({ failed }); });

/**
 * Writes one failed command after a prompt that starts with `lead` and says where the mark went: the row it's on and
 * the text there.
 * @param {string} lead
 * @param {string} command
 */
const markOf = (lead, command, { saysInput = true } = {}) => app.eval(async (t, mark, lead, command, saysInput) => {
  const { state } = await t.import('store.js');
  const tab = [...state.tabs.values()].find(x => x.view?.term);
  const { term } = tab.view;
  const write = text => new Promise(r => term.write(text, r));
  await write(`\r\n${mark.prompt}${lead}~ > ${saysInput ? mark.input : ''}${command}\r\n${mark.run}`);
  await write(`no such thing\r\n${mark.ended}`);
  await new Promise(r => setTimeout(r, 200)); // decorations render on the next frame
  const run = tab.lastCommand;
  const marker = run.markMarker && !run.markMarker.isDisposed ? run.markMarker : run.promptMarker;
  return { text: term.buffer.active.getLine(marker.line).translateToString(true).trim(), failMarks: t.$$('.cmd-mark.fail').length };
}, { ...MARK, ended: MARK.ended(1) }, lead, command, saysInput);

step('a prompt that starts with an empty line has its mark on the line with the command', async () => {
  const shown = await markOf('\r\n', 'false-after-blank');
  assert.equal(shown.text, '~ > false-after-blank');
  assert.ok(shown.failMarks > 0);
});

step('so does one that never says where its input starts (a rebuilt Starship prompt)', async () => {
  const shown = await markOf('\r\n', 'false-no-input-mark', { saysInput: false });
  assert.equal(shown.text, '~ > false-no-input-mark');
});

step('a command has no mark on the right, where it would sit beside other lines', async () => {
  await markOf('', 'false-no-right-mark');
  const drawn = await app.eval(t => {
    const ruler = /** @type {HTMLCanvasElement} */ (t.$('.xterm-decoration-overview-ruler'));
    return ruler.getContext('2d').getImageData(0, 0, ruler.width, ruler.height).data.some(value => value > 0);
  });
  assert.equal(drawn, false);
});

step('a prompt without an empty line keeps its mark on the prompt marker', async () => {
  const shown = await markOf('', 'false-plain');
  assert.equal(shown.text, '~ > false-plain');
});
