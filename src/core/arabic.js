// Unicode Script_Extensions + Mark, not a broad Arabic range. Preserve hamza/maddah letter semantics.
const mark = /\p{Mark}/u,
  arabic = /\p{Script_Extensions=Arabic}/u;
const letterMarks = new Set([0x0653, 0x0654, 0x0655, 0x065f]);
export const isHarakat = (c) =>
  mark.test(c) && arabic.test(c) && !letterMarks.has(c.codePointAt(0));
export function arabicProjection(source, language = "ar", harakat = "with") {
  if (language !== "ar" || harakat !== "without")
    return {
      text: source,
      toDisplay: (i) => i,
      toSource: (i) => i,
    };
  const forward = new Uint32Array(source.length + 1),
    reverse = [];
  let raw = 0,
    shown = 0,
    text = "";
  reverse[0] = 0;
  for (const c of source) {
    const keep = !isHarakat(c);
    if (keep) {
      text += c;
      for (let j = 1; j <= c.length; j++) {
        forward[raw + j] = shown + j;
        reverse[shown + j] = raw + j;
      }
      shown += c.length;
    } else {
      for (let j = 1; j <= c.length; j++) forward[raw + j] = shown;
      reverse[shown] = raw + c.length;
    }
    raw += c.length;
  }
  return {
    text,
    toDisplay: (i) => forward[Math.max(0, Math.min(source.length, i))],
    toSource: (i) => reverse[Math.max(0, Math.min(text.length, i))],
  };
}
export const arabicText = (source, language, harakat) =>
  arabicProjection(source, language, harakat).text;
