import test from 'node:test';
import assert from 'node:assert/strict';

const { showCommands, commandsShown, emptyInputBox } = await import('../../src/Termilly.Desktop/wwwroot/js/nativecommands.js');

/** A terminal whose keys the test presses, and a clock it moves. */
function setUp() {
  let listener = null;
  const clock = { now: 1000 };
  const term = { onData: l => { listener = l; return { dispose: () => { listener = null; } }; } };
  const tab = { agent: { state: 'idle' } };
  const now = () => clock.now;
  showCommands(tab, term, now);
  const press = (data, after = 100) => { clock.now += after; listener?.(data); };
  return { tab, clock, now, press, listening: () => !!listener };
}

test('it shows till the list is left without a command, once the agent had time to draw it', () => {
  const { tab, clock, now, press, listening } = setUp();
  assert.equal(commandsShown(tab, true, now), true, 'the list isn\'t drawn yet');
  assert.equal(commandsShown(tab, false, now), true);
  press('\x7f', 600);
  assert.equal(commandsShown(tab, true, now), false);
  assert.equal(listening(), false);
  clock.now += 100;
  assert.equal(commandsShown(tab, false, now), false, 'done for good');
});

test('after a command ran, what it printed stays till a key is pressed', () => {
  const { tab, now, press } = setUp();
  press('changelog', 200);
  press('\r', 400);
  assert.equal(commandsShown(tab, true, now), true, 'its output to be read');
  press('\x1b');
  assert.equal(commandsShown(tab, true, now), false);
});

test('a panel of its own keeps it, and a command that starts a turn ends it', () => {
  const { tab, now, press } = setUp();
  press('tasks\r', 700);
  assert.equal(commandsShown(tab, false, now), true);
  tab.agent.state = 'working';
  assert.equal(commandsShown(tab, false, now), false);
});

test('a whole command sent from the box keeps what it printed till a key, though no Enter was pressed in the terminal', () => {
  let listener = null;
  const clock = { now: 1000 };
  const tab = { agent: { state: 'idle' } };
  const now = () => clock.now;
  showCommands(tab, { onData: l => { listener = l; return { dispose() {} }; } }, now, true);
  clock.now += 2000;
  assert.equal(commandsShown(tab, true, now), true);
  clock.now += 10;
  listener('\x1b');
  assert.equal(commandsShown(tab, true, now), false);
});

test('Copilot\'s empty input box is read by its edges and bar', () => {
  const box = line => ['┃ ● Changelog for v1.0.128', '', ' ~        Session: 4.48 AIC used', '╻▄▄▄▄▄▄▄▄▄▄', line, '╹▀▀▀▀▀▀▀▀▀▀ / commands · ? help'];
  assert.equal(emptyInputBox(box('┃ ')), true);
  assert.equal(emptyInputBox(box('┃ /changelog')), false);
  // A panel in the box's place (/tasks).
  assert.equal(emptyInputBox(['╭──────╮', '│ Tasks │', '│ esc close │', '╰──────╯']), false);
});
