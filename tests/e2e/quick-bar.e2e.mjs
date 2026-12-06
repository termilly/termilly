// The Quick bar, where Recently closed was: it and Discovered are there to start with (Discovered's menu holds what the
// Remote section did, with Add a computer), + adds a new terminal with a profile,
// a title bar button dragged onto the row is added there while its group stays where it was, a title bar button's
// right-click pins it there or unpins it, a button dragged along the
// row (or Minimal's strip) moves, its right-click removes it, they're kept across a restart, and the rail stacks the
// same ones with the sidebar closed.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: js/quickbar.js js/quickbardrag.js js/discovered.js js/discoveredmenu.js js/toolbar.js js/popups.js css/sidebar.css
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { skipTour, until } from './gitsteps.mjs';

/** The row, the rail's stack, and a button in them. */
const ROW = '#quick-bar';
const RAIL = '#rail-quick-bar';
const BUTTON = '[data-quick]';
/** How far the pointer goes before a drag starts (js/toolbar.js DRAG_START_PX), and a little more. */
const DRAG_PAST_PX = 8;

let app;
let failed = false;

/** @param {string} name @param {() => Promise<void>} body */
const step = (name, body) => test(name, async () => {
  try { await body(); } catch (e) {
    failed = true;
    await app?.screenshot(name.replace(/\W+/g, '-')).catch(() => null);
    throw e;
  }
});

/** The buttons as saved, and the tooltips the row shows. */
const buttons = () => app.eval(async (t, row, one) => {
  const { state } = await t.import('store.js');
  const names = [...t.$$(`${row} ${one}`)].map(el => el.dataset.tip || el.title);
  return { saved: state.quickBar.map(s => s.kind + (s.id ? `:${s.id}` : '')), names };
}, ROW, BUTTON);

/** Picks a row in the open menu by its label, and in the submenu it opens. @param {string[]} labels */
const pickMenu = labels => app.eval(async (t, labels) => {
  for (const label of labels) {
    const row = [...t.$$('.context-menu .menu-row')].find(r => r.querySelector('.menu-label')?.textContent === label);
    if (!row) throw new Error(`no menu row ${label}`);
    row.click();
    await new Promise(r => setTimeout(r, 100));
  }
}, labels);

before(async () => {
  app = await startApp({ name: 'quick-bar' });
  await app.waitFor('.pane .xterm');
  await skipTour(app);
});

after(async () => { await app?.stop({ failed }); });

step('Recently closed and Discovered are there to start with, in the row at the sidebar\'s foot; Recently closed opens the closed list', async () => {
  assert.deepEqual((await buttons()).saved, ['history', 'discovered']);
  assert.deepEqual((await buttons()).names.map(n => n.replace(/:.*/, '')), ['Recently closed', 'Discovered']);
  assert.equal(await app.eval(t => !!t.$('#remote')), false, 'no Remote section');
  assert.equal(await app.eval((t, s) => t.reachable(s), `${ROW} ${BUTTON}`), true);
  await app.click(`${ROW} ${BUTTON}`);
  await until(() => app.eval(t => !!t.$('.palette') && !t.$('.palette').hidden), 'the palette open on Recently closed');
  await app.key('.palette input', 'Escape');
});

/** What Discovered's list shows: its pinned places and the rest, by name. */
const discovered = () => app.eval(t => ({
  pinned: [...t.$$('.dc-pinned .dc-row .menu-label')].map(l => l.textContent),
  rest: [...t.$$('.dc-rest .dc-row .menu-label')].map(l => l.textContent),
  kinds: [...t.$$('.dc-rest .dc-kind')].map(h => h.firstChild?.textContent),
}));

step('Discovered lists every place found once, by kind, with the find box ready and Add a computer at the end', async () => {
  await app.eval(async t => {
    const { state, emit, EVENTS } = await t.import('store.js');
    for (const name of ['optiplex', 'mac', 'mac-intel']) state.profiles.push({ id: `e2e-ssh-${name}`, name, source: 'ssh', tags: [] });
    state.profiles.push({ id: 'e2e-serial-com1', name: 'COM1', source: 'serial', tags: [] });
    emit(EVENTS.profiles);
  });
  await app.click(`${ROW} [data-quick="1"]`);
  await until(() => app.eval(t => t.visible('.dc-pop')), 'the list open');
  assert.deepEqual(await discovered(), { pinned: [], rest: ['mac', 'mac-intel', 'optiplex', 'COM1'], kinds: ['SSH hosts', 'Serial & consoles'] });
  assert.equal(await app.eval(t => globalThis.document.activeElement === t.$('.dc-pop input')), true, 'the find box has the keyboard');
  assert.equal(await app.eval(t => t.reachable('.dc-pop [data-dc="add"]')), true, 'Add a computer can be reached');
});

step('a row\'s pin moves it to Pinned, and typing finds a place in either group', async () => {
  await app.eval(t => [...t.$$('.dc-rest .dc-row')].find(r => r.querySelector('.menu-label').textContent === 'optiplex').querySelector('[data-dc="pin"]').click());
  await until(async () => (await discovered()).pinned.includes('optiplex'), 'optiplex pinned');
  assert.deepEqual((await discovered()).rest, ['mac', 'mac-intel', 'COM1']);
  await app.eval(t => {
    const input = t.$('.dc-pop input');
    input.value = 'intel';
    input.dispatchEvent(new globalThis.Event('input'));
  });
  assert.deepEqual(await discovered(), { pinned: [], rest: ['mac-intel'], kinds: ['SSH hosts'] });
  await app.key('.dc-pop input', 'Escape');
  await until(() => app.eval(t => !t.visible('.dc-pop')), 'the list closed');
});

step('+ adds a new terminal with a profile, which opens one with it', async () => {
  const profile = await app.eval(async t => (await t.import('store.js')).state.profiles[0]);
  await app.click(`${ROW} [data-quick-add]`);
  await pickMenu(['New terminal', profile.name]);
  assert.deepEqual((await buttons()).saved, ['history', 'discovered', `profile:${profile.id}`]);
  assert.equal((await buttons()).names[2], `New ${profile.name} terminal`);
  const before = await app.eval(async t => (await t.import('store.js')).state.tabs.size);
  await app.click(`${ROW} [data-quick="2"]`);
  await until(async () => (await app.eval(async t => (await t.import('store.js')).state.tabs.size)) === before + 1, 'a new terminal');
});

step('+ menu\'s New terminal and Title bar button rows each show their own icon, picked or not', async () => {
  /** Opens + › label and says, for each row of its submenu, whether it shows its own icon. @param {string} label */
  const icons = async label => {
    await app.click(`${ROW} [data-quick-add]`);
    await pickMenu([label]);
    const shown = await app.eval(t => [...[...t.$$('.context-menu')].at(-1).querySelectorAll('.menu-row')]
      .map(r => !!r.querySelector('.menu-icon .badge, .menu-icon svg')));
    await app.key('.context-menu .menu-row', 'Escape');
    await app.key('.context-menu .menu-row', 'Escape');
    return shown;
  };
  const terminals = await icons('New terminal');
  assert.ok(terminals.length > 0 && terminals.every(Boolean), `every profile has its badge: ${terminals}`);
  const tools = await icons('Title bar button');
  assert.ok(tools.length > 0 && tools.every(Boolean), `every title bar button has its icon: ${tools}`);
});

step('the add slot is an empty square, after the last button, shown only with the pointer or the keyboard on the row', async () => {
  const slot = () => app.eval((t, row) => {
    const add = t.$(`${row} [data-quick-add]`);
    const last = [...t.$$(`${row} [data-quick]`)].at(-1);
    return { opacity: globalThis.getComputedStyle(add).opacity, empty: !add.querySelector('svg') && !add.textContent.trim(),
      next: add.previousElementSibling === last, gap: Math.round(add.getBoundingClientRect().left - last.getBoundingClientRect().right) };
  }, ROW);
  // The menus the steps before closed gave the keyboard back to the row: off it, the slot fades out.
  await app.eval(() => globalThis.document.activeElement?.blur());
  await until(async () => (await slot()).opacity === '0', 'hidden at rest');
  const rest = await slot();
  assert.ok(rest.empty, 'no + in it: the title bar\'s + opens terminals');
  assert.ok(rest.next && rest.gap >= 0 && rest.gap < 8, `right after the last button, on its line: ${JSON.stringify(rest)}`);
  await app.eval((t, row) => t.$(`${row} [data-quick-add]`).focus(), ROW);
  await until(async () => (await slot()).opacity === '1', 'shown with the keyboard on it');
  await app.eval(() => globalThis.document.activeElement.blur());
});

step('a title bar button added to the Quick bar opens its menu from there, not from the title bar', async () => {
  await app.click(`${ROW} [data-quick-add]`);
  await pickMenu(['Title bar button']);
  await app.eval(t => [...[...t.$$('.context-menu')].at(-1).querySelectorAll('.menu-row')].find(r => r.querySelector('.menu-label').textContent === 'New terminal').click());
  // Picking it closes the menus; one left open is closed here.
  await app.eval(t => t.$('.context-menu .menu-row')?.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await until(async () => (await buttons()).saved.includes('tool:new-button'), 'the title bar\'s + on the Quick bar');
  const at = (await buttons()).saved.indexOf('tool:new-button');
  await app.click(`${ROW} [data-quick="${at}"]`);
  await until(() => app.eval(t => t.visible('#profile-menu')), 'the new terminal menu open');
  const where = await app.eval((t, row, at) => {
    const menu = t.$('#profile-menu').getBoundingClientRect();
    const copy = t.$(`${row} [data-quick="${at}"]`).getBoundingClientRect();
    return { gap: Math.round(copy.top - menu.bottom), copyOpen: t.$(`${row} [data-quick="${at}"]`).classList.contains('open'), barOpen: t.$('#new-button').classList.contains('open') };
  }, ROW, at);
  assert.ok(where.gap >= 0 && where.gap < 12, `above the Quick bar's copy: ${JSON.stringify(where)}`);
  assert.deepEqual([where.copyOpen, where.barOpen], [true, false], 'the copy is lit, not the title bar\'s button');
  await app.click(`${ROW} [data-quick="${at}"]`);
  await until(() => app.eval(t => !t.visible('#profile-menu')), 'a second click on the copy closes it, as on the title bar');
  await app.eval(async (t, at) => (await t.import('quickbar.js')).removeFromQuickBar(at), at);
});

step('+ › Snippet lists snippets under where they come from, with their commands; a click adds one and the list stays, a second takes it off', async () => {
  await app.eval(async t => {
    const { GROUPS } = await t.import('store.js');
    (await t.import('preferences.js')).updateSettings(GROUPS.commands, { snippets: [{ name: 'Say hello', command: 'echo hello-quick-bar' }] });
  });
  await app.click(`${ROW} [data-quick-add]`);
  await pickMenu(['Snippet']);
  await app.waitFor('.qs-pop:not([hidden])');
  const shown = await app.eval(t => ({
    focused: t.$('.qs-pop input') === globalThis.document.activeElement,
    heads: [...t.$$('.qs-head')].map(el => el.textContent),
    row: (r => r && { name: r.querySelector('.sp-name').textContent, cmd: r.querySelector('.sp-cmd').textContent })(t.$('.qs-row')),
  }));
  assert.ok(shown.focused, 'the find box has the keyboard');
  assert.ok(shown.heads[0]?.startsWith('This computer'), 'this computer\'s snippets under their heading');
  assert.deepEqual(shown.row, { name: 'Say hello', cmd: 'echo hello-quick-bar' });
  await app.screenshot('snippet-picker');
  await app.click('.qs-row');
  await until(async () => (await buttons()).saved.includes('snippet:Say hello'), 'the snippet on the Quick bar');
  assert.ok(await app.eval(t => !t.$('.qs-pop').hidden && !!t.$('.qs-row .qs-tick')), 'the list stays open, the snippet ticked');
  // Beside the + menu as its submenu, in the window, its row reachable where it's drawn, after the Quick bar was drawn again.
  const placed = await app.eval(t => {
    const pop = t.$('.qs-pop').getBoundingClientRect();
    const snippetRow = [...t.$$('.context-menu .menu-row')].find(r => r.querySelector('.menu-label')?.textContent === 'Snippet');
    const r = t.$('.qs-row').getBoundingClientRect();
    const hit = globalThis.document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      beside: !!snippetRow && pop.left >= snippetRow.getBoundingClientRect().right - 2,
      inside: pop.top >= 0 && pop.bottom <= globalThis.innerHeight, reachable: !!hit?.closest('.qs-row'),
    };
  });
  assert.deepEqual(placed, { beside: true, inside: true, reachable: true });
  await app.click('.qs-row');
  await until(async () => !(await buttons()).saved.includes('snippet:Say hello'), 'the snippet off again');
  await app.key('.qs-pop input', 'Escape');
});

step('a title bar button dragged onto the row is added where it was let go, and its group stays where it was', async () => {
  const where = () => app.eval(t => JSON.stringify(t.$('#main-tools').getBoundingClientRect()));
  const groupBefore = await where();
  await app.eval((t, row, past) => {
    globalThis.document.body.setPointerCapture = () => {};
    const button = t.$('#todo-button');
    const b = button.getBoundingClientRect();
    const first = t.$(`${row} [data-quick="0"]`).getBoundingClientRect();
    const from = [b.left + b.width / 2, b.top + b.height / 2];
    // Onto the row, just before its first button.
    const to = [first.left + 2, first.top + first.height / 2];
    const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
    button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(from)));
    for (const p of [[from[0] + past, from[1] + past], to, to]) globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(p)));
    if (!t.$(`${row}.drop .qb-slot`)) throw new Error('no place shown for it in the row');
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(to)));
  }, ROW, DRAG_PAST_PX);
  assert.deepEqual((await buttons()).saved.slice(0, 2), ['tool:todo-button', 'history']);
  assert.equal(await where(), groupBefore, 'the group is where it was');
  assert.equal(await app.eval(t => !!t.$('.qb-ghost')), false, 'nothing left under the pointer');
});

step('let go at the window\'s very edge, the group docks there as before instead of going into the row', async () => {
  const before = (await buttons()).saved;
  await app.eval((t, past) => {
    const button = t.$('#notepad-button');
    const b = button.getBoundingClientRect();
    const from = [b.left + b.width / 2, b.top + b.height / 2];
    const row = t.$('#quick-bar').getBoundingClientRect();
    // Over the row, but at the window's bottom edge.
    const to = [row.left + 40, globalThis.innerHeight - 4];
    const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
    button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(from)));
    for (const p of [[from[0] + past, from[1] + past], to]) globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(p)));
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(to)));
  }, DRAG_PAST_PX);
  assert.deepEqual((await buttons()).saved, before, 'nothing added');
  assert.equal(await app.eval(t => t.$('#main-tools').dataset.side), 'bottom', 'the group docked at the bottom');
  // Back to the title bar, where the next steps find it.
  await app.eval(async t => {
    (await t.import('store.js')).state.toolbar = { side: 'top', beside: 'right', at: 1 };
    (await t.import('toolbar.js')).initToolbar();
  });
  assert.equal(await app.eval(t => t.$('#main-tools').dataset.side), 'top');
});

step('a title bar button\'s right-click pins it to the Quick bar, and unpins it once it\'s there', async () => {
  const before = (await buttons()).saved;
  /** Right-clicks Notepad's button and says what its menu offers. */
  const offered = () => app.eval(t => {
    t.contextmenu('#notepad-button');
    return [...t.$$('.context-menu .menu-row')].map(r => r.querySelector('.menu-label')?.textContent);
  });
  assert.deepEqual(await offered(), ['Pin to the Quick bar']);
  await pickMenu(['Pin to the Quick bar']);
  assert.deepEqual((await buttons()).saved, [...before, 'tool:notepad-button']);
  assert.deepEqual(await offered(), ['Unpin from the Quick bar']);
  await pickMenu(['Unpin from the Quick bar']);
  assert.deepEqual((await buttons()).saved, before);
});

/**
 * Drags a button along a row and lets it go just past another (by their places), as a user rearranges them.
 * @param {string} row @param {number} from @param {number} past
 */
const dragAlong = (row, from, past) => app.eval((t, row, from, past, start) => {
  const button = t.$(`${row} [data-quick="${from}"]`);
  const target = t.$(`${row} [data-quick="${past}"]`).getBoundingClientRect();
  const b = button.getBoundingClientRect();
  const down = [b.left + b.width / 2, b.top + b.height / 2];
  // Right over the other button: further, it would go into the one after it and pass that too.
  const up = [target.left + target.width / 2, target.top + target.height / 2];
  const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
  button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(down)));
  for (const p of [[down[0] + start, down[1]], up]) globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(p)));
  globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(up)));
}, row, from, past, DRAG_PAST_PX);

step('a button dragged along the row takes its new place while still held, as soon as it goes into the next one, and is saved there when let go', async () => {
  const before = (await buttons()).saved;
  const held = await app.eval((t, row, start) => {
    const button = t.$(`${row} [data-quick="0"]`);
    const target = t.$(`${row} [data-quick="1"]`).getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const down = [b.left + b.width / 2, b.top + b.height / 2];
    // Just into the next button's place: a few pixels past the gap between them, far short of its middle.
    const into = [down[0] + (target.left - b.right) + start, down[1]];
    const at = ([x, y]) => ({ bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: x, clientY: y });
    button.dispatchEvent(new globalThis.PointerEvent('pointerdown', at(down)));
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointermove', at(into)));
    const order = [...t.$$(`${row} [data-quick]`)].map(el => el.dataset.quick);
    // The buttons it passes over don't light up (css/sidebar.css .qb-dragging), only while it's held.
    const quiet = t.$(row).classList.contains('qb-dragging');
    globalThis.dispatchEvent(new globalThis.PointerEvent('pointerup', at(into)));
    return { order, quiet, after: t.$(row).classList.contains('qb-dragging') };
  }, ROW, DRAG_PAST_PX);
  assert.deepEqual(held.order.slice(0, 2), ['1', '0'], 'the held button already sits after the one it passed');
  assert.deepEqual([held.quiet, held.after], [true, false], 'the others stay unlit while it is held');
  assert.deepEqual((await buttons()).saved.slice(0, 2), [before[1], before[0]]);
  await dragAlong(ROW, 0, 1);
  assert.deepEqual((await buttons()).saved, before, 'and back');
});

/** The labels of a button's right-click menu, the menu closed again. @param {string} row @param {number} i */
const buttonMenuLabels = (row, i) => app.eval(async (t, row, i) => {
  t.$(`${row} [data-quick="${i}"]`).dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  const labels = [...t.$$('.context-menu .menu-row .menu-label')].map(l => l.textContent);
  (await t.import('popups.js')).closeAll();
  return labels;
}, row, i);

step('a button dragged along the row moves there; its right-click only removes it', async () => {
  await dragAlong(ROW, 0, 1);
  assert.deepEqual((await buttons()).saved.slice(0, 2), ['history', 'tool:todo-button']);
  const labels = await buttonMenuLabels(ROW, 1);
  for (const gone of ['Move left', 'Move right', 'Add to the Quick bar']) assert.ok(!labels.includes(gone), `no ${gone}`);
  assert.ok(labels.includes('Remove from the Quick bar'));
  await app.eval((t, row) => t.$(`${row} [data-quick="1"]`).dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true })), ROW);
  await pickMenu(['Remove from the Quick bar']);
  assert.equal((await buttons()).saved.includes('tool:todo-button'), false);
});

step('in Minimal, a button dragged along the strip\'s Quick bar moves there', async () => {
  const STRIP = '#title-quick-bar';
  const setting = patch => app.eval(async (t, p) => (await t.import('preferences.js')).updateSettings('interface', p), patch);
  await setting({ layout: 'minimal', minimalButtons: 'strip', minimalQuickBar: true });
  try {
    await until(() => app.eval((t, s) => t.$$(`${s} [data-quick]`).length > 1 && t.visible(`${s} [data-quick="1"]`), STRIP), 'the strip shows the Quick bar');
    const before = (await buttons()).saved;
    await dragAlong(STRIP, 0, 1);
    assert.deepEqual((await buttons()).saved.slice(0, 2), [before[1], before[0]]);
    await dragAlong(STRIP, 0, 1);
    assert.deepEqual((await buttons()).saved, before, 'and back');
  } finally {
    await setting({ layout: 'normal' });
  }
});

step('with the sidebar closed, the rail stacks the same buttons', async () => {
  await app.eval(async t => (await t.import('sidebar.js')).toggleSidebar());
  await until(() => app.eval((t, rail) => t.visible(rail), RAIL), 'the rail shows its buttons');
  const inRail = await app.eval((t, rail, one) => t.$$(`${rail} ${one}`).length, RAIL, BUTTON);
  assert.equal(inRail, (await buttons()).saved.length);
  await app.eval(async t => (await t.import('sidebar.js')).toggleSidebar());
});

/** The open menu's Clear row: whether it's there and greyed out, the menu closed again. @param {string} target */
const clearRow = target => app.eval(async (t, target) => {
  t.$(target).dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  const row = [...t.$$('.context-menu .menu-row')].find(r => r.querySelector('.menu-label')?.textContent === 'Clear the Quick bar');
  const seen = { there: !!row, disabled: !!row?.disabled };
  (await t.import('popups.js')).closeAll();
  return seen;
}, target);

step('Clear the Quick bar, in a button\'s right-click and the row\'s, takes every button off; with none left it is greyed out', async () => {
  assert.ok((await buttons()).saved.length > 1, 'some buttons to clear');
  assert.deepEqual(await clearRow(ROW), { there: true, disabled: false }, 'in the row\'s own right-click');
  await app.eval((t, row) => t.$(`${row} [data-quick="1"]`).dispatchEvent(new globalThis.MouseEvent('contextmenu', { bubbles: true, cancelable: true })), ROW);
  await pickMenu(['Clear the Quick bar']);
  assert.deepEqual(await buttons(), { saved: [], names: [] });
  assert.equal(await app.eval((t, row) => !!t.$(`${row} [data-quick-add]`), ROW), true, 'the add slot stays');
  assert.deepEqual(await clearRow(ROW), { there: true, disabled: true });
  await app.click(`${ROW} [data-quick-add]`);
  await pickMenu(['Recently closed']);
  assert.deepEqual((await buttons()).saved, ['history'], '+ adds them back');
});

/** The window's layout, as minimal.js marks it on the page. */
const layoutNow = () => app.eval(() => globalThis.document.body.dataset.layout);

step('+ adds the Layout switch, which goes to Minimal and, from Minimal\'s strip, back to Normal', async () => {
  await app.click(`${ROW} [data-quick-add]`);
  await pickMenu(['Normal/Minimal layout']);
  assert.deepEqual((await buttons()).saved, ['history', 'layout']);
  assert.equal((await buttons()).names[1], 'Switch to Minimal');
  await app.click(`${ROW} [data-quick="1"]`);
  await until(async () => (await layoutNow()) === 'minimal', 'Minimal');
  assert.equal(await app.eval(t => t.$('#title-quick-bar [data-quick="1"]').title), 'Switch to Normal');
  assert.equal(await app.eval(t => t.visible('#title-quick-bar [data-quick="1"]')), true, 'the switch shows in Minimal\'s strip');
  // What a click at its middle would land on: the switch itself, not something over it.
  assert.equal(await app.eval(t => {
    const button = t.$('#title-quick-bar [data-quick="1"]');
    const r = button.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && button.contains(globalThis.document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), true, 'a click there reaches the switch');
  await app.click('#title-quick-bar [data-quick="1"]');
  await until(async () => (await layoutNow()) === 'normal', 'Normal again');
});
