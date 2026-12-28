// @ts-check
// Small copies of pictures, for the ones shown in the Chat view (js/compactpictures.js, js/chatpictures.js): a
// screenshot drawn at its own size for each would make the chat heavy to scroll.

/** A picture, or one still being read; null when it couldn't be. @typedef {Blob | null | Promise<Blob | null>} Picture */

/** The small copy's size in pixels: twice what the chat shows, for a sharp screen. */
const WIDTH = 256;
const HEIGHT = 192;
const FLAT = '2d';

/** The small copies, by their picture; null for one that can't be drawn. @type {WeakMap<object, string | null>} */
const made = new WeakMap();
/** @type {WeakMap<object, Promise<string | null>>} */
const making = new WeakMap();

/** The small copy as a data: URL; null when it can't be drawn, undefined until it's made (makeThumbnail). @param {Picture} picture */
export const thumbnailOf = picture => (picture ? made.get(picture) : null);

/**
 * Makes a picture's small copy, once.
 * @param {Picture} picture
 * @returns {Promise<string | null>}
 */
export function makeThumbnail(picture) {
  if (!picture) return Promise.resolve(null);
  const work = making.get(picture) ?? small(picture).then(url => {
    made.set(picture, url);
    return url;
  });
  making.set(picture, work);
  return work;
}

/** @param {Picture} picture @returns {Promise<string | null>} */
async function small(picture) {
  /** @type {string | null} */
  let url = null;
  try {
    const blob = await picture;
    if (!blob) return null;
    url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    await image.decode();
    return covering(image);
  } catch (e) {
    // Not a picture this browser can draw, or a copied file that went meanwhile.
    if (!(e instanceof DOMException)) throw e;
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

/** The picture filling the small copy, its middle kept. @param {HTMLImageElement} image */
function covering(image) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const scale = Math.max(WIDTH / image.naturalWidth, HEIGHT / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  canvas.getContext(FLAT)?.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
  return canvas.toDataURL();
}
