// @ts-check
// Implement's card on a To do task: a team clicked is picked and shown pressed, the card stays up and nothing starts;
// Start then runs the picked team. With no team picked, or the pick let go, Start runs the card's plan as before.
// Covers: js/todocard.js css/todo.css
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';

/**
 * Opens the card with stand-in starts, clicks `clicks` on it in turn, and says what started and what showed pressed.
 * @param {any} app @param {string[]} clicks selectors on the card
 */
const clickCard = (app, clicks) => app.eval(async (t, clicks) => {
  const { openImplementCard } = await t.import('todocard.js');
  /** @type {string[]} */
  const started = [];
  const body = /** @type {HTMLElement} */ (t.$('body'));
  const at = body.appendChild(body.ownerDocument.createElement('button'));
  const plan = { by: 'claude', reviewers: [], rounds: 1, run: 'terminal' };
  openImplementCard(at, {
    title: 'Make a popup', plan, agents: ['claude'], reviewers: [], keep: false,
    teams: [{ id: 't1', name: 'Simple team' }, { id: 't2', name: 'Full team' }],
    team: id => started.push(`team ${id}`), start: () => started.push('plan'), manageTeams: () => started.push('manage'),
  });
  await t.waitFor('.td-card [data-card="team"]');
  /** @type {{ started: string[], pressed: string[], open: boolean, focus?: string | null, keepOff?: boolean }[]} */
  const seen = [];
  for (const selector of clicks) {
    /** @type {HTMLElement} */ (t.$(`.td-card ${selector}`)).click();
    await new Promise(r => setTimeout(r, 50));
    const card = t.$('.td-card');
    seen.push({
      started: [...started], open: !!card && !card.hidden,
      pressed: card ? [...card.querySelectorAll('[data-card="team"][aria-pressed="true"].on')].map(b => b.textContent) : [],
      ...(card ? {
        focus: /** @type {HTMLElement | null} */ (card.ownerDocument.activeElement)?.dataset.team ?? null,
        keepOff: /** @type {HTMLInputElement} */ (card.querySelector('[data-card="keep"]')).disabled,
      } : {}),
    });
  }
  at.remove();
  return seen;
}, clicks);

test('a team clicked on Implement\'s card is picked; Start runs it', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'todo-implement-team' });
    await app.waitFor('.xterm');
    const T1 = '[data-team="t1"]', T2 = '[data-team="t2"]', START = '[data-card="start"]';

    // The keyboard stays on the team clicked; "Use for this list" is for the plan, so it's off while a team is picked.
    assert.deepEqual(await clickCard(app, [T1, T2, START]), [
      { started: [], pressed: ['Simple team'], open: true, focus: 't1', keepOff: true },
      { started: [], pressed: ['Full team'], open: true, focus: 't2', keepOff: true },
      { started: ['team t2'], pressed: [], open: false },
    ]);
    // Clicked again, the pick is let go: Start runs the plan, as it did before teams.
    assert.deepEqual(await clickCard(app, [T1, T1, START]), [
      { started: [], pressed: ['Simple team'], open: true, focus: 't1', keepOff: true },
      { started: [], pressed: [], open: true, focus: 't1', keepOff: false },
      { started: ['plan'], pressed: [], open: false },
    ]);
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
