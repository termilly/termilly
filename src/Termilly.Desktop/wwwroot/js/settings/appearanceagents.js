// @ts-check
// Settings › Appearance › Agents: the view new agents open in, the Termilly view's style, and what shows while an agent
// works. What agents may do and report stays in Settings › Terminal › Agents.

import { ICONS } from '../ui.js';
import { row, seg, group } from './controls.js';
import { SECTION } from './page.js';
import { VIEWS } from '../agentview.js';
import { styleChoice } from './agentstyles.js';
import { workingChoice } from './agentworkingpick.js';

/** @type {import('./page.js').Section} */
const AGENTS = {
  id: SECTION.appearanceAgents,
  label: 'Agents', tab: 'Agents', parent: SECTION.appearance, icon: ICONS.appearance,
  html: () => group('Agents',
    row('New agents open in', 'Change it for one terminal in its title bar.', seg('agents.openIn', VIEWS.map(v => [v.view, v.label])),
      { keywords: 'agent claude codex view minimal messages compact detailed full termilly output' })
    + row('Termilly view style', 'For every view but Native.', styleChoice(),
      { stack: true, keywords: 'agent claude codex view style margin thread chapters small terminals look output' })
    + row('While an agent works', 'What shows beside "is working" in the Termilly view.', workingChoice(),
      { stack: true, keywords: 'agent working busy spinner animation dot colon orbit blink logo' })),
};

export default AGENTS;
