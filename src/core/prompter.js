import { fallbackWords } from "./unicodeWords";
import { surfaceDefaults, validSurface } from "./readingSurface";
import { presentationDefaults, validPresentation } from "./presentation";
import { blockDefaults, validBlocks, readingModes } from "./blocks";
import { maskDefaults, validMask } from "./readingMask";
import { guideDefaults, validGuide } from "./guide";
import { footerDefaults, validFooter } from "./footer";
/** Raw UTF-16 ranges for DOM Range; code-point offsets remain available for notes. */
export function wordRanges(body, language = "en") {
  const segments =
    typeof Intl.Segmenter === "function"
      ? [...new Intl.Segmenter(language, { granularity: "word" }).segment(body)]
          .filter((s) => s.isWordLike)
          .map((s) => ({ start: s.index, end: s.index + s.segment.length }))
      : fallbackWords(body).map((s) => ({
          start: s.index,
          end: s.index + s[0].length,
        }));
  let previous = 0,
    offset = 0;
  return segments.map((s, i) => {
    offset += [...body.slice(previous, s.start)].length;
    previous = s.start;
    return {
      ...s,
      offset,
      punctuation: /[.!?。！？…]/u.test(
        body.slice(s.end, segments[i + 1]?.start ?? body.length),
      )
        ? 1
        : /[,;:،؛]/u.test(
              body.slice(s.end, segments[i + 1]?.start ?? body.length),
            )
          ? 0.4
          : 0,
    };
  });
}
export function buildGeometry(words, lineHeight = 32, delay = 0.5) {
  if (!words.length) return [{ y: 0, word: 0, beat: 0 }];
  const points = [{ y: words[0].y - lineHeight / 2, word: 0, beat: 0 }];
  let beat = 0;
  words.forEach((word, i) => {
    beat += 1 + word.punctuation * delay;
    const last = points.at(-1);
    if (i > 0 && Math.abs(last.y - word.y) < 2)
      Object.assign(last, { word: i + 1, beat });
    else points.push({ y: word.y, word: i + 1, beat });
  });
  return points;
}
export function interpolate(points, value, from, to) {
  if (!points.length) return 0;
  if (value <= points[0][from]) return points[0][to];
  for (let i = 1; i < points.length; i++) {
    if (value <= points[i][from]) {
      const a = points[i - 1],
        b = points[i];
      return (
        a[to] + ((b[to] - a[to]) * (value - a[from])) / (b[from] - a[from] || 1)
      );
    }
  }
  return points.at(-1)[to];
}
export function wordsAtLine(points, y) {
  return points.reduce((n, p) => (p.y <= y + 0.5 ? p.word : n), 0);
}
export const clampSpeed = (value) =>
  Math.max(50, Math.min(1000, Number(value) || 50));
export const backgrounds = [
  "paper",
  "sepia",
  "mist",
  "sage",
  "softGray",
  "graphite",
];
export const readingDefaults = {
  ...presentationDefaults,
  ...surfaceDefaults,
  ...footerDefaults,
  ...guideDefaults,
  ...maskDefaults,
  ...blockDefaults,
  readingMode: "auto",
  guidedMotion: "original",
  arabicHarakat: "with",
  scrollSpeed: 180,
  textWidth: 680,
  textAlign: "start",
  paragraphSpacing: 1.25,
  punctuationDelay: 0.5,
  mirror: false,
};
export function validReadingPreferences(p) {
  return (
    (p.guidedMotion === undefined ||
      ["original", "smooth"].includes(p.guidedMotion)) &&
    validSurface(p) &&
    validPresentation(p) &&
    validFooter(p) &&
    validGuide(p) &&
    validMask(p) &&
    validBlocks(p) &&
    (p.arabicHarakat === undefined ||
      ["with", "without"].includes(p.arabicHarakat)) &&
    (p.readingMode === undefined || readingModes.includes(p.readingMode)) &&
    (p.scrollSpeed === undefined ||
      (Number.isFinite(p.scrollSpeed) &&
        p.scrollSpeed >= 50 &&
        p.scrollSpeed <= 1000)) &&
    (p.textWidth === undefined ||
      (Number.isFinite(p.textWidth) &&
        p.textWidth >= 320 &&
        p.textWidth <= 1000)) &&
    (p.textAlign === undefined ||
      ["start", "center", "justify"].includes(p.textAlign)) &&
    (p.paragraphSpacing === undefined ||
      (Number.isFinite(p.paragraphSpacing) &&
        p.paragraphSpacing >= 0.5 &&
        p.paragraphSpacing <= 3)) &&
    (p.punctuationDelay === undefined ||
      (Number.isFinite(p.punctuationDelay) &&
        p.punctuationDelay >= 0 &&
        p.punctuationDelay <= 2)) &&
    (p.mirror === undefined || typeof p.mirror === "boolean")
  );
}

export function pickReadingPreferences(p) {
  const keys = [
    ...Object.keys(readingDefaults),
    "fontSize",
    "lineHeight",
    "background",
  ];
  return Object.fromEntries(
    keys.filter((key) => p[key] !== undefined).map((key) => [key, p[key]]),
  );
}
export function validDocumentPreferences(p) {
  return (
    !!p &&
    typeof p === "object" &&
    !Array.isArray(p) &&
    validReadingPreferences(p) &&
    (p.fontSize === undefined ||
      (Number.isFinite(p.fontSize) && p.fontSize >= 16 && p.fontSize <= 64)) &&
    (p.lineHeight === undefined ||
      (Number.isFinite(p.lineHeight) &&
        p.lineHeight >= 1.2 &&
        p.lineHeight <= 2.5)) &&
    (p.background === undefined || backgrounds.includes(p.background))
  );
}
