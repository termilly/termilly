// Tests for a team member's agent badge (src/Termilly.Desktop/wwwroot/js/teamviews.js agentBadge): the agent's own
// picture, as its terminals show it (js/badgeicons.js), in Settings › Teams and under a run in the sidebar.
// Run with: node --test tests/js/teamagentbadge.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = /** @type {any} */ ({ addEventListener() {}, external: { receiveMessage() {}, sendMessage() {} } });
globalThis.document = /** @type {any} */ ({ documentElement: { dataset: {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });

const { agentBadge } = await import('../../src/Termilly.Desktop/wwwroot/js/teamviews.js');
const { badgeHtml, BADGE_SIZE } = await import('../../src/Termilly.Desktop/wwwroot/js/ui.js');
const { TEAM_AGENT, PROFILE_ICON } = await import('../../src/Termilly.Desktop/wwwroot/js/constants.js');

for (const [agent, icon, name] of [[TEAM_AGENT.claude, PROFILE_ICON.claude, 'Claude Code'], [TEAM_AGENT.codex, PROFILE_ICON.codex, 'Codex']]) {
  test(`a ${name} member shows ${name}'s picture, not letters`, () => {
    const html = agentBadge(agent);
    assert.match(html, new RegExp(`class="badge ${BADGE_SIZE.small} tm-agent"`));
    assert.match(html, new RegExp(`data-icon="${icon}"`));
    assert.match(html, /<svg class="badge-mark"/);
    assert.match(html, new RegExp(`title="${name}"`));
    assert.doesNotMatch(html, />C[CX]</);
  });

  test(`a big ${name} badge is the large picture a terminal's large badge has`, () => {
    assert.equal(agentBadge(agent, true), badgeHtml({ icon }, `${BADGE_SIZE.large} tm-agent`, name));
  });
}
