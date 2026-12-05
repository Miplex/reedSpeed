// Resolve the first strong letter, not the document's language or its digits.
export function contentDirection(text, fallback = "ltr") {
  for (const c of text) {
    if (/\p{Letter}/u.test(c))
      return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(c) ? "rtl" : "ltr";
  }
  return fallback;
}

// Only isolate complete runs; concatenating their text always yields the source.
export function bidiRuns(text) {
  const runs = [];
  for (const match of text.matchAll(/[\p{L}\p{N}\p{M}\u200c\u200d]+/gu)) {
    const direction = contentDirection(match[0], null);
    const before = runs.at(-1);
    if (
      before &&
      (!direction || direction === before.dir) &&
      /^[ \t]+$/u.test(text.slice(before.end, match.index))
    ) {
      before.end = match.index + match[0].length;
    } else
      runs.push({
        start: match.index,
        end: match.index + match[0].length,
        dir: direction,
      });
  }
  return runs;
}
