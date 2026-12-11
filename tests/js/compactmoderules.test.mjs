import test from 'node:test';
import assert from 'node:assert/strict';

const js = '../../src/Termilly.Desktop/wwwroot/js';
const { MODE, MODES, modeOnScreen, reachMode } = await import(`${js}/compactmoderules.js`);

test('the menu offers the four modes, in order', () => {
  assert.deepEqual(MODES.map(m => m.label), ['Ask for approval', 'Accept edits', 'Approve for me', 'Full access']);
  assert.deepEqual(MODES.map(m => m.id), ['default', 'acceptEdits', 'auto', 'bypassPermissions']);
  assert.deepEqual(MODES.map(m => m.icon), ['shieldAsk', 'shieldEdit', 'shieldCheck', 'shieldAlert'], 'one shield, a different mark inside');
});

test('the mode is read from the status line at the screen\'s end, and asks when it names none', () => {
  assert.equal(modeOnScreen(['> ', '  ? for shortcuts', '']), MODE.ask);
  assert.equal(modeOnScreen(['> ', '  ⏸ manual mode on', '']), MODE.ask);
  assert.equal(modeOnScreen(['> ', '  ⏵⏵ accept edits on (shift+tab to cycle)']), MODE.edits);
  assert.equal(modeOnScreen(['> ', '  ⏵⏵ auto mode on']), MODE.auto);
  assert.equal(modeOnScreen(['> ', '  ⏵⏵ bypass permissions on', '', '']), MODE.full);
  assert.equal(modeOnScreen(['> ', '  ⏸ plan mode on']), MODE.plan);
  // Words further up (a reply quoting them) are not the status line.
  assert.equal(modeOnScreen(['I turned plan mode on earlier', 'a', 'b', 'c', '> ', '  ? for shortcuts']), MODE.ask);
});

/** A session whose Shift+Tab goes round `cycle`. */
function session(cycle, at = 0) {
  const s = { at, presses: 0 };
  return { s, read: () => cycle[s.at], press: () => { s.at = (s.at + 1) % cycle.length; s.presses++; }, changed: async () => true };
}

test('Shift+Tab is pressed until the wanted mode shows', async () => {
  const claude = session([MODE.ask, MODE.edits, MODE.plan, MODE.full, MODE.auto]);
  assert.equal(await reachMode({ wanted: MODE.full, ...claude }), true);
  assert.equal(claude.s.presses, 3);
  assert.equal(await reachMode({ wanted: MODE.full, ...claude }), true);
  assert.equal(claude.s.presses, 3, 'already there: no key');
  assert.equal(await reachMode({ wanted: MODE.ask, ...claude }), true);
  assert.equal(claude.s.presses, 5);
});

test('a mode the session doesn\'t offer ends the round where it started', async () => {
  const claude = session([MODE.ask, MODE.edits, MODE.plan], 1);
  assert.equal(await reachMode({ wanted: MODE.full, ...claude }), false);
  assert.equal(claude.read(), MODE.edits);
  assert.equal(claude.s.presses, 3);
});

test('a press that changes nothing ends it', async () => {
  const claude = session([MODE.ask, MODE.edits]);
  let presses = 0;
  assert.equal(await reachMode({ wanted: MODE.edits, read: claude.read, press: () => { presses++; }, changed: async () => false }), false);
  assert.equal(presses, 1);
});
