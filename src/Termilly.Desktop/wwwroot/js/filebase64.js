// @ts-check
// A file's bytes as messages to the host carry them.

/** @param {Blob} file @returns {Promise<string>} */
export const base64Of = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});
