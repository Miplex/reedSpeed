// Presentation preferences live in readingPreferences, independently of wordPosition.
export const presentationDefaults = {
  readingPresentation: "continuous",
  viewFont: "sans",
  viewMargin: 24,
  bookSpread: false,
  focusWords: 8,
  focusLine: true,
  focusWord: true,
  focusWordTransition: "instant",
  focusDimPrevious: 0.65,
  focusDimNext: 0.65,
  focusPosition: 38,
  focusHeight: 64,
  focusMarker: true,
  focusMirrorX: false,
  focusMirrorY: false,
};
export const viewFonts = {
  sans: '"Noto Sans Arabic", system-ui, sans-serif',
  serif: 'Georgia, "Noto Sans Arabic", serif',
  mono: 'ui-monospace, "Noto Sans Arabic", monospace',
};
export function effectivePresentation(prefs) {
  return ["standard", "auto", "guided"].includes(prefs.readingMode)
    ? prefs.readingPresentation || "continuous"
    : "continuous";
}
export function validPresentation(p) {
  return Object.entries(presentationDefaults).every(([key, fallback]) => {
    const v = p[key];
    if (v === undefined) return true;
    if (typeof fallback === "boolean") return typeof v === "boolean";
    if (key === "readingPresentation")
      return ["continuous", "book", "focus"].includes(v);
    if (key === "focusWordTransition") return ["instant", "smooth"].includes(v);
    if (key === "viewFont") return Object.hasOwn(viewFonts, v);
    const [min, max] = {
      viewMargin: [8, 80],
      focusWords: [1, 30],
      focusDimPrevious: [0, 1],
      focusDimNext: [0, 1],
      focusPosition: [10, 85],
      focusHeight: [24, 240],
    }[key];
    return (
      Number.isFinite(v) &&
      v >= min &&
      v <= max &&
      (key !== "focusWords" || Number.isInteger(v))
    );
  });
}
export function pageAt(pages, position) {
  let lo = 0,
    hi = pages.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (pages[mid].start <= position) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
// Only complete measured lines move to the next page. Indices are source words.
export function paginateLines(layouts, height) {
  if (!layouts.length) return [];
  const pages = [];
  let start = 0,
    top = layouts[0].top;
  for (let i = 1; i < layouts.length; i++) {
    if (
      layouts[i].bottom - top > height &&
      layouts[i].top > layouts[i - 1].top + 1
    ) {
      pages.push({ start, end: i });
      start = i;
      top = layouts[i].top;
    }
  }
  pages.push({ start, end: layouts.length });
  return pages;
}
export function focusLines(body, words, count) {
  const lines = [];
  let start = 0;
  for (let i = 1; i <= words.length; i++) {
    if (
      i === words.length ||
      i - start >= count ||
      /\n/.test(body.slice(words[i - 1].end, words[i]?.start))
    ) {
      lines.push({ start, end: i });
      start = i;
    }
  }
  return lines;
}
export function sourceSlice(body, words, start, end) {
  return body.slice(
    start === 0 ? 0 : (words[start]?.start ?? body.length),
    end === words.length ? body.length : (words[end]?.start ?? body.length),
  );
}
