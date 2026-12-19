// @ts-check
// Gift a star, in the menu of the logo on the window's status bar (js/windowbar.js): stars Termilly on GitHub from the
// account gh is signed in to on this computer (the host's GitHubStar.cs). Where gh can't, the repository opens in the
// browser, to star it there.

import { PAGE } from './protocol.js';
import { PRODUCT } from './constants.js';
import { send } from './host.js';
import { askGitHub } from './github.js';
import { showToast, TOAST } from './toasts.js';
import { starText } from './giftstartext.js';

export async function giftStar() {
  const toast = showToast({ text: 'Sending your star…', state: TOAST.running });
  /** @type {import('./giftstartext.js').StarGiven} */
  const given = await askGitHub(PAGE.githubStar, {}).catch(() => ({ starred: false }));
  toast.update({ text: starText(given) });
  if (!given.starred) send(PAGE.openUrl, { url: PRODUCT.repositoryUrl });
}
