/** Display blocks reference the existing wordRanges; source text is never token-rewritten. */
export const blockDefaults = {
  blockVariant: "A",
  blockSwipes: true,
  blockLines: 4,
  blockAuto: false,
  blockDelay: 0.5,
  blockHidePrevious: true,
  blockHideFuture: true,
  blockWindowHeight: 240,
  blockWindowLines: 6,
  blockGroupSize: 2,
};
export const readingModes = ["auto", "standard", "guided", "rsvp", "block"];
export function validBlocks(p) {
  const number = (key, min, max, integer = false) =>
    p[key] === undefined ||
    (Number.isFinite(p[key]) &&
      p[key] >= min &&
      p[key] <= max &&
      (!integer || Number.isInteger(p[key])));
  return (
    (p.blockVariant === undefined ||
      ["A", "B", "C", "D", "E"].includes(p.blockVariant)) &&
    number("blockLines", 1, 30, true) &&
    number("blockDelay", 0, 10) &&
    number("blockWindowHeight", 80, 800, true) &&
    number("blockWindowLines", 1, 30, true) &&
    number("blockGroupSize", 1, 3, true) &&
    ["blockAuto", "blockHidePrevious", "blockHideFuture", "blockSwipes"].every(
      (k) => p[k] === undefined || typeof p[k] === "boolean",
    )
  );
}
export const isDiscrete = (p) =>
  p.readingMode === "rsvp" ||
  (p.readingMode === "block" && p.blockVariant !== "D");
export function makeBlocks(
  words,
  paragraphs,
  layouts,
  prefs,
  height = 400,
  lineHeight = 38,
  baseWord = 0,
) {
  if (!words.length) return [];
  const variant = prefs.readingMode === "rsvp" ? "E" : prefs.blockVariant;
  const ends = [];
  if (variant === "E") {
    const size = prefs.readingMode === "rsvp" ? 1 : prefs.blockGroupSize;
    for (let end = size - (baseWord % size); end < words.length; end += size)
      ends.push(end);
  } else if (variant === "C") {
    let i = 0,
      start = 0;
    for (const p of paragraphs) {
      const end = p.utfEnd ?? start + p.body.length;
      while (i < words.length && words[i].start < end) i++;
      if (i > (ends.at(-1) || 0)) ends.push(i);
      start = end + (p.separator ?? "\n\n").length;
    }
  } else {
    const lines = [];
    layouts.forEach((w, i) => {
      if (!lines.length || Math.abs(lines.at(-1).y - w.y) > 2)
        lines.push({ start: i, end: i + 1, y: w.y });
      else lines.at(-1).end = i + 1;
    });
    if (!lines.length) lines.push({ start: 0, end: words.length, y: 0 });
    let first = 0;
    lines.forEach((line, i) => {
      const next = lines[i + 1];
      const full =
        variant === "B"
          ? i - first + 1 >= prefs.blockLines
          : next &&
            next.y - lines[first].y + lineHeight >
              Math.max(lineHeight, height - 96);
      if (full || !next) {
        ends.push(line.end);
        first = i + 1;
      }
    });
  }
  if (ends.at(-1) !== words.length) ends.push(words.length);
  let start = 0;
  return ends.map((end) => {
    const b = { start, end };
    start = end;
    return b;
  });
}
export function blockAt(blocks, position) {
  let lo = 0,
    hi = blocks.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (position < blocks[mid].end) hi = mid;
    else lo = mid + 1;
  }
  return Math.max(0, lo);
}
export function blockTarget(blocks, position, direction, baseWord = 0) {
  if (direction < 0 && position <= 0.001 && baseWord > 0) return -1;
  if (!blocks.length) return 0;
  const i = blockAt(blocks, position),
    current = blocks[i];
  return direction > 0
    ? current.end
    : position > current.start + 0.001
      ? current.start
      : blocks[Math.max(0, i - 1)].start;
}
/** Active-time clock. Weighted punctuation beats and page delays never alter target WPM. */
export function advanceBlocks(position, wait, dt, words, blocks, prefs) {
  const auto =
    prefs.readingMode === "rsvp" ||
    prefs.blockVariant === "E" ||
    prefs.blockAuto;
  if (!auto || !words.length) return { position, wait };
  let remaining = Math.max(0, dt);
  if (wait > 0) {
    const used = Math.min(wait, remaining);
    wait -= used;
    remaining -= used;
  }
  while (remaining > 1e-8 && position < words.length) {
    const wi = Math.floor(position),
      weight = 1 + words[wi].punctuation * prefs.punctuationDelay;
    const time = ((wi + 1 - position) * weight * 60) / prefs.scrollSpeed;
    if (remaining < time) {
      position += (remaining * prefs.scrollSpeed) / (60 * weight);
      break;
    }
    remaining -= time;
    position = wi + 1;
    const prior = blocks[blockAt(blocks, Math.max(0, position - 0.001))];
    if (
      prior?.end === position &&
      position < words.length &&
      prefs.blockVariant !== "E" &&
      prefs.readingMode !== "rsvp"
    ) {
      const delay = prefs.blockDelay,
        used = Math.min(delay, remaining);
      wait = delay - used;
      remaining -= used;
      if (wait > 0) break;
    }
  }
  return { position, wait };
}
export function blockText(body, words, block) {
  if (!block) return "";
  const start = block.start === 0 ? 0 : words[block.start].start;
  const end = block.end < words.length ? words[block.end].start : body.length;
  return body.slice(start, end);
}
export function movingWindowStyle(prefs) {
  const center = `clamp(${prefs.guideThickness / 2}px, var(--mask-guide-position), calc(100% - ${prefs.guideThickness / 2}px))`;
  const half =
    (prefs.blockWindowLines === undefined
      ? prefs.blockWindowHeight
      : prefs.blockWindowLines *
        (prefs.fontSize || 20) *
        (prefs.lineHeight || 1.9)) / 2;
  const top = prefs.blockHidePrevious
    ? `max(0px, calc(${center} - ${half}px))`
    : "0px";
  const bottom = prefs.blockHideFuture
    ? `max(0px, calc(100% - ${center} - ${half}px))`
    : "0px";
  return { clipPath: `inset(${top} 0px ${bottom} 0px)` };
}
export const isMovingWindow = (p) =>
  p.readingMode === "block" && p.blockVariant === "D";
