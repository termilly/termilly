// @ts-check
// A choice of one (.seg) is words with an accent line under the picked one and a hairline under the row, not a framed
// box; what's picked by sight (colour swatches, icons) keeps its frame. A team's page loses its round corners in
// Minimal, as the terminals do, and has them in Normal.
// Run with: npm run e2e (on Linux, under Xvfb; see tests/e2e/harness.mjs).
// Covers: css/base.css css/backgrounds.css css/settings.css css/teams.css css/minimal.css js/settings/controls.js js/teampage.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './harness.mjs';
import { until } from './gitsteps.mjs';

/** The Settings choice looked at: When Termilly starts. */
const CHOICE = '.seg[data-setting="session.restore"]';
const TEAM_PAGE = '.team-page';
const NONE = '0px';
const FRAME = '1px';
const CLEAR = 'rgba(0, 0, 0, 0)';
/** A shadow inside its element, as a browser writes it: "inset" before the lengths or after them. @param {string} lengths */
const inside = lengths => new RegExp(`inset ${lengths}|${lengths} inset`);
/** The picked one's line: 2px along its bottom edge. */
const PICKED_LINE = inside('0px -2px 0px 0px');
/** The row's hairline: 1px along its bottom edge. */
const ROW_LINE = inside('0px -1px 0px 0px');
/** The framed kinds' picked one: a 1px outline. */
const PICKED_BOX = inside('0px 0px 0px 1px');

/** How a choice in the page is drawn: its frame, and its picked and unpicked buttons. */
const drawn = (app, selector) => app.eval((t, sel) => {
  const row = t.$(sel);
  const css = el => globalThis.getComputedStyle(el);
  // The accent as the browser writes a colour, to find it in a shadow.
  const probe = row.ownerDocument.createElement('i');
  probe.style.color = 'var(--accent)';
  row.append(probe);
  const accent = css(probe).color;
  probe.remove();
  const picked = row.querySelector('button.on');
  const other = row.querySelector('button:not(.on)');
  return { frame: css(row).borderTopWidth, pad: css(row).paddingTop, line: css(row).boxShadow, accent, picked: { fill: css(picked).backgroundColor, shadow: css(picked).boxShadow }, other: css(other).boxShadow };
}, selector);

/** A choice of a kind, put in the page for the look alone: its frame and its picked button's shadow. */
const sample = (app, kind) => app.eval((t, kind) => {
  const holder = t.$('body').ownerDocument.createElement('div');
  holder.innerHTML = `<span class="seg ${kind.cls ?? ''}" ${kind.attr ?? ''}><button class="on">a</button><button>b</button></span>`;
  t.$('body').append(holder);
  const row = holder.firstElementChild;
  const got = { frame: globalThis.getComputedStyle(row).borderTopWidth, picked: globalThis.getComputedStyle(row.querySelector('.on')).boxShadow };
  holder.remove();
  return got;
}, kind);

const corners = app => app.eval((t, sel) => globalThis.getComputedStyle(t.$(sel)).borderTopLeftRadius, TEAM_PAGE);
const layout = (app, value) => app.eval(async (t, v) => (await t.import('preferences.js')).updateSettings('interface', { layout: v }), value);

test('a choice is words with an accent line under the picked one; a team page is square in Minimal', async () => {
  let app, failed = true;
  try {
    app = await startApp({ name: 'tabs-look' });
    await app.waitFor('.pane .xterm');

    await app.eval(async t => (await t.import('settings.js')).openSettings('workspaces'));
    await app.waitFor(`${CHOICE} button.on`);
    const choice = await drawn(app, CHOICE);
    assert.equal(choice.frame, NONE, 'no frame around the choices');
    assert.equal(choice.pad, NONE, 'no padding inside a frame');
    assert.match(choice.line, ROW_LINE, 'a hairline under the row');
    assert.equal(choice.picked.fill, CLEAR, 'the picked one is not a filled box');
    assert.match(choice.picked.shadow, PICKED_LINE, 'the picked one has a line under it');
    assert.ok(choice.picked.shadow.includes(choice.accent), `the line is the accent colour: ${choice.picked.shadow}`);
    assert.ok(!choice.other.includes(choice.accent), `an unpicked one has no accent line: ${choice.other}`);
    await app.screenshot('choice');

    // Picked by sight: colour swatches and icons keep their frame, and an icon its box.
    assert.equal((await sample(app, { cls: 'swatch-choice' })).frame, FRAME, 'colour swatches keep their frame');
    const icons = await sample(app, { attr: 'data-icon-choice' });
    assert.equal(icons.frame, FRAME, 'icons keep their frame');
    assert.match(icons.picked, PICKED_BOX, 'the picked icon keeps its box');
    await app.eval(async t => (await t.import('settings.js')).toggleSettings());

    await app.eval(async t => (await t.import('teampage.js')).openStart((await t.import('store.js')).state.activeId));
    await app.waitFor(`${TEAM_PAGE} .tm-start`);
    const normal = await corners(app);
    assert.notEqual(normal, NONE, 'round corners in Normal');
    await layout(app, 'minimal');
    await until(async () => (await corners(app)) === NONE, 'the team page square in Minimal');
    await app.screenshot('team-page-minimal');
    await layout(app, 'normal');
    await until(async () => (await corners(app)) === normal, 'round again in Normal');
    failed = false;
  } finally {
    await app?.stop({ failed });
  }
});
