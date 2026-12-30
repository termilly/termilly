// @ts-check
// The start of a longer text, for where there is room for a line or two.

/** Where a sentence ends: its stop and a space. Not after a digit: "1. First" is a list. */
const SENTENCE_END = /(?<=[^\d\s][.!?])\s+/;

/** A text's sentences. @param {string} text */
export const sentencesOf = text => text.trim().split(SENTENCE_END);

/** A text's first sentences. @param {string} text @param {number} n */
export const firstSentences = (text, n) => sentencesOf(text).slice(0, n).join(' ');
