// @ts-check
// Settings › Appearance › Agents: what shows beside "is working" in the Termilly view, each choice a small picture of that
// line with its sign moving as it does there (js/agentworking.js).

import { SETTING_VALUES } from '../constants.js';
import { workingMarkAt } from '../agentworking.js';
import { pictureSeg } from './controls.js';

const { agentWorking } = SETTING_VALUES;

/** The setting the choice is bound to. */
const WORKING_SETTING = 'agents.working';
/** "is working", drawn as a line of text beside the sign (css/settings.css .seg.pictures .live). */
const WORDS = '<path class="live" d="M32 23h46v2h-46z"/>';
/** The pulsing dot as the picture draws it. */
const DOT = '<path class="live" d="M19 21h6v6h-6z"/>';
/** Where the mark sits in the 96 by 48 picture: on whole pixels, level with the words. */
const MARK_X = 14;
const MARK_Y = 16;

/** @type {readonly { kind: string, label: string }[]} */
const CHOICES = Object.freeze([
  { kind: agentWorking.dot, label: 'Dot' },
  { kind: agentWorking.blink, label: 'Blinking colon' },
  { kind: agentWorking.orbit, label: 'Orbiting dot' },
]);

/** The choice, bound to its setting. */
export const workingChoice = () => pictureSeg(WORKING_SETTING, CHOICES.map(c =>
  [c.kind, c.label, (c.kind === agentWorking.dot ? DOT : workingMarkAt(c.kind, MARK_X, MARK_Y)) + WORDS]));
