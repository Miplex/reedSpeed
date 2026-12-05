// Include attached marks in the fallback, so Arabic vowels never split a word.
export const fallbackWords = (text) => [
  ...text.matchAll(
    /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’\-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu,
  ),
];
