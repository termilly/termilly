// @ts-check
// Settings › Appearance › Agents: the turn the Custom view's preview draws (customviewpick.js), with every kind of line
// in it: thinking, words on the way, each kind of step with what it printed or changed, a failed test, the final answer.

import { COMPACT_KIND, COMPACT_VERB } from '../constants.js';

/** @typedef {import('../compactsteps.js').CompactLine} CompactLine */

/** When the sample's prompt was written: a morning, so its times read as times. */
const STARTED = new Date(2026, 0, 12, 10, 14).getTime();
const MINUTE_MS = 60_000;

/**
 * A step that's over.
 * @param {string} key
 * @param {string} verb
 * @param {string} text
 * @param {string} detail
 * @param {CompactLine['step']} [step]
 * @returns {CompactLine}
 */
const step = (key, verb, text, detail, step = null) => ({ key, kind: COMPACT_KIND.tool, verb, text, detail, failed: false, done: true, step });

/** @type {readonly CompactLine[]} */
export const SAMPLE_TURN = Object.freeze([
  { key: 'prompt', kind: COMPACT_KIND.prompt, text: 'The start menu shows twice. Find out why and fix it.', at: STARTED },
  { key: 'think-1', kind: COMPACT_KIND.thinking, text: 'The menu is drawn first and swapped a second later, so I\'m checking how typed keys are tracked.' },
  { key: 'words-1', kind: COMPACT_KIND.reply, text: 'I\'ll look at how the view tells a start menu from the live terminal.', final: false, at: STARTED + MINUTE_MS },
  step('read-1', COMPACT_VERB.read, 'js/menu.js', '135 lines'),
  step('read-2', COMPACT_VERB.read, 'js/input.js', '88 lines'),
  step('search', COMPACT_VERB.search, 'enteredAt in js/', '2 matches', { took: '0.8s', output: 'menu.js:126:  const enteredAt = tab.enteredAt ?? 0;\ninput.js:41:  tab.enteredAt = now();' }),
  { key: 'think-2', kind: COMPACT_KIND.thinking, text: 'That is the cause: the menu is drawn once as a start menu and once as the live terminal.' },
  { key: 'words-2', kind: COMPACT_KIND.reply, text: 'Found it. A menu shown before you press Enter is counted twice.', final: false, at: STARTED + 2 * MINUTE_MS },
  step('edit', COMPACT_VERB.edit, 'js/menu.js', '+2 -1', { diff: '@@ -126,2 +126,3 @@\n   const enteredAt = tab.enteredAt ?? 0;\n-  return drawn > enteredAt;\n+  if (!enteredAt) return false;\n+  return drawn > enteredAt;' }),
  { ...step('test-1', COMPACT_VERB.test, 'npm test', 'exit 1', { took: '38s', output: 'a start menu shows once\n  expected 1 menu, got 2\npass 211\nfail 1' }), failed: true },
  step('write', COMPACT_VERB.edit, 'js/drawer.js', '+1 -1', { diff: '@@ -52,1 +52,1 @@\n-  if (menu) show(menu);\n+  if (menu && !tab.startMenu) show(menu);' }),
  step('test-2', COMPACT_VERB.test, 'npm test', '212 passed', { took: '36s', output: 'pass 212\nfail 0' }),
  step('mcp', COMPACT_VERB.mcp, 'termilly finish_task', 'done'),
  { key: 'answer', kind: COMPACT_KIND.reply, text: 'Fixed. The start menu now shows once.', final: true, at: STARTED + 4 * MINUTE_MS },
  { key: 'end', kind: COMPACT_KIND.end, text: '', detail: '4m 12s' },
]);
