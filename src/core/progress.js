/** The motion/seek word index is the only source of reading progress. Guide coordinates are visual. */
export function readingProgress(position, total, base = 0) {
  total = Math.max(0, Number.isFinite(total) ? total : 0);
  const wordPosition = Math.max(
    0,
    Math.min(total, (Number.isFinite(position) ? position : 0) + base),
  );
  const read = Math.min(total, Math.floor(wordPosition + 1e-7));
  return {
    wordPosition,
    read,
    remaining: total - read,
    percent: total
      ? Math.min(100, Math.max(0, (wordPosition / total) * 100))
      : 0,
  };
}
