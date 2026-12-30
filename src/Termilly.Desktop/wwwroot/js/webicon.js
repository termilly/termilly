// @ts-check
// A web link's icon: GitHub's mark for an address on GitHub, else the one its place uses for links.

import { ICONS } from './ui.js';
import { isGitHub } from './githubaddress.js';

/** @param {string} address @param {string} [other] */
export const webIcon = (address, other = ICONS.link) => (isGitHub(address) ? ICONS.github : other);
