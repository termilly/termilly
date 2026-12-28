// @ts-check
// A picture of a chat in a window over the app: whole, and at its own size once clicked (js/compactpictures.js,
// js/chatpictures.js). Esc, Enter, the cross and a click beside it close it.

import { modal } from './dialogs.js';
import { find } from './dom.js';
import { escapeHtml, ICONS } from './ui.js';

/** The window's class (css/chatpictures.css), and the picture's while it shows at its own size. */
const DIALOG = 'picture-preview';
const FULL_SIZE = 'full-size';
/** The picture's event when it can't be drawn. */
const UNREADABLE = 'error';
const LOADING = 'Loading…';
const GONE = 'This picture can’t be shown.';

/**
 * @param {import('./thumbnail.js').Picture} picture
 * @param {string} name what it's called: Image #1
 */
export function previewPicture(picture, name) {
  /** @type {string | null} */
  let url = null;
  let closed = false;
  const html = `<div class="picture-preview-body"><p>${LOADING}</p></div><button class="picture-preview-close" data-cancel title="Close">${ICONS.cross}</button>`;
  const shown = modal(DIALOG, html, (dialog, close) => {
    dialog.setAttribute('aria-label', name);
    const body = find(dialog, '.picture-preview-body');
    const say = () => { body.innerHTML = `<p>${GONE}</p>`; };
    void Promise.resolve(picture).then(blob => {
      if (closed) return;
      if (!blob) return say();
      url = URL.createObjectURL(blob);
      body.innerHTML = `<img src="${url}" alt="${escapeHtml(name)}">`;
      const image = find(body, 'img');
      image.addEventListener(UNREADABLE, say);
      image.addEventListener('click', () => image.classList.toggle(FULL_SIZE));
    });
    return { submit: () => close(null) };
  });
  return shown.finally(() => {
    closed = true;
    if (url) URL.revokeObjectURL(url);
  });
}
