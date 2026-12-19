// The Snippets window in the Git window's look: Commands and Prompts as tabs with their counts, the list's rows, and a
// flat editor where Cancel and Save show only once something changed, switches save, and Add value puts a value Termilly
// fills in at the caret. Run with: npm run e2e (on Linux, under Xvfb).
// Covers: js/snippetswindow.js js/snippetswindowparts.js js/snippetfields.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

const SNIPPETS = [
  { id: 'e2e-logs', name: 'Tail logs', command: 'kubectl logs -f {{pod}} -n {{namespace=default}}' },
  { id: 'e2e-prune', name: 'Docker clean up', command: 'docker system prune -f' },
  { id: 'e2e-review', name: 'Review my changes', command: 'Review the changes on {{branch}}.', kind: 'prompt', fill: true },
];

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

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** What the editor shows: its name, the line under it, which buttons show, and the values line. */
const editor = () => app.eval(t => {
  const shown = action => { const b = t.$(`.sn-edit [data-sw="${action}"]`); return !!b && !b.hidden; };
  return {
    name: t.$('.sn-edit [name="name"]')?.value ?? null,
    sub: t.$('.sn-edit [data-sub]')?.textContent.trim() ?? '',
    uses: t.$('.sn-edit [data-uses]')?.textContent.trim() ?? '',
    command: t.$('.sn-edit [name="command"]')?.value ?? null,
    buttons: ['cancel', 'save', 'duplicate', 'delete'].filter(shown),
    run: t.$('.sn-edit [data-sw="run"]')?.textContent.trim() ?? '',
  };
});

/** This computer's snippet by its id, as saved. @param {string} id */
const saved = id => app.eval(async (t, id) => (await t.import('snippets.js')).globalSnippets().find(s => s.id === id) ?? null, id);

before(async () => {
  app = await startApp({ name: 'snippets-window' });
  await app.waitFor('.pane .xterm');
  await app.eval(async (t, snippets) => {
    const { GROUPS } = await t.import('store.js');
    const { updateSettings } = await t.import('preferences.js');
    updateSettings(GROUPS.commands, { snippets });
  }, SNIPPETS);
  await app.eval(async t => (await t.import('snippetswindow.js')).openSnippetsWindow({ id: 'e2e-logs' }));
  await app.waitFor('.sn-edit [name="name"]');
});

after(async () => { await app?.stop({ failed }); });

step('Commands and Prompts are tabs with their counts; the rows say where each is kept', async () => {
  const look = await app.eval(t => ({
    tabs: t.$$('.sn-tabs [data-kind]').map(b => b.textContent.trim()),
    on: t.$('.sn-tabs .on')?.dataset.kind,
    rows: t.$$('.sn-row').map(r => [r.querySelector('.sn-row-name').textContent, r.querySelector('.sn-where').textContent]),
    places: t.$$('.sn-bar [data-place]').length,
  }));
  assert.deepEqual(look.tabs, ['Commands2', 'Prompts1']);
  assert.equal(look.on, 'command');
  assert.deepEqual(look.rows, [['Tail logs', 'This computer'], ['Docker clean up', 'This computer']]);
  assert.equal(look.places, 0, 'one place: no bar to pick from');
  await app.screenshot('snippets-window');
});

step('a saved snippet shows Duplicate and Delete, and its values', async () => {
  const e = await editor();
  assert.equal(e.name, 'Tail logs');
  assert.equal(e.sub, 'This computer, in every folder');
  assert.deepEqual(e.buttons, ['duplicate', 'delete']);
  assert.match(e.uses, /^Uses pod, namespace \(default if left empty\)\.$/);
});

step('a change brings Cancel and Save; Cancel puts back what was saved', async () => {
  await app.type('.sn-edit [name="name"]', 'Tail pod logs');
  let e = await editor();
  assert.deepEqual(e.buttons, ['cancel', 'save']);
  assert.equal(e.sub, 'Changed, not saved');
  await app.click('.sn-edit [data-sw="cancel"]');
  e = await editor();
  assert.equal(e.name, 'Tail logs');
  assert.deepEqual(e.buttons, ['duplicate', 'delete']);
});

step('a switch is a change: Press Enter off saves, and Run becomes Type it', async () => {
  await app.click('.sn-edit [role="switch"][name="enter"]');
  assert.deepEqual((await editor()).buttons, ['cancel', 'save']);
  await app.click('.sn-edit [data-sw="save"]');
  await pause(300);
  assert.equal((await saved('e2e-logs'))?.enter, false);
  const e = await editor();
  assert.deepEqual(e.buttons, ['duplicate', 'delete']);
  assert.equal(e.run, 'Type it');
});

step('Add value puts a value Termilly fills in at the caret', async () => {
  await app.eval(t => { const box = t.$('.sn-edit [name="command"]'); box.focus(); box.setSelectionRange(box.value.length, box.value.length); });
  await app.click('.sn-edit [data-sw="add-value"]');
  await app.waitFor('.sn-values-menu .menu-row');
  const rows = await app.eval(t => t.$$('.sn-values-menu .menu-label').map(l => l.textContent));
  assert.ok(rows.includes('{{branch}}') && !rows.includes('{{selection}}'), 'a command gets the values safe in one');
  await app.eval(t => t.$$('.sn-values-menu .menu-row').find(r => r.textContent.includes('{{branch}}')).click());
  const e = await editor();
  assert.match(e.command, /\{\{branch\}\}$/);
  assert.match(e.uses, /Termilly fills in branch\.$/);
  await app.click('.sn-edit [data-sw="cancel"]');
});

step('the Prompts tab shows its prompts, Send right away in place of Press Enter', async () => {
  await app.click('.sn-tabs [data-kind="prompt"]');
  await app.waitFor('.sn-edit [name="name"]');
  const look = await app.eval(t => ({
    name: t.$('.sn-edit [name="name"]').value,
    labels: t.$$('.sn-edit .sn-frow:not([hidden]) .sn-flabel').map(l => l.textContent),
  }));
  assert.equal(look.name, 'Review my changes');
  assert.ok(look.labels.includes('Send right away') && look.labels.includes('Fill in what Termilly knows'));
  await app.screenshot('snippets-window-prompt');
});
