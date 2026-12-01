/** Paint-only viewport mask. The guide and word geometry share the same clamp. */
export const maskDefaults = {
  textDisplay: "normal",
  maskStyle: "hard",
  maskTransitionHeight: 48,
  maskOpacity: 1,
};
export function validMask(p) {
  return (
    (p.textDisplay === undefined ||
      ["normal", "maskBelow"].includes(p.textDisplay)) &&
    (p.maskStyle === undefined || ["hard", "gradient"].includes(p.maskStyle)) &&
    (p.maskTransitionHeight === undefined ||
      (Number.isFinite(p.maskTransitionHeight) &&
        p.maskTransitionHeight >= 0 &&
        p.maskTransitionHeight <= 200)) &&
    (p.maskOpacity === undefined ||
      (Number.isFinite(p.maskOpacity) &&
        p.maskOpacity >= 0 &&
        p.maskOpacity <= 1))
  );
}
export function readingMaskStyle(prefs) {
  if (prefs.textDisplay !== "maskBelow") return undefined;
  const boundary =
    "clamp(calc(var(--mask-guide-thickness) / 2), var(--mask-guide-position), calc(100% - var(--mask-guide-thickness) / 2))";
  const end =
    prefs.maskStyle === "gradient"
      ? `min(100%, calc(${boundary} + ${prefs.maskTransitionHeight}px))`
      : boundary;
  const mask = `linear-gradient(to bottom, #000 0px, #000 ${boundary}, rgb(0 0 0 / ${1 - prefs.maskOpacity}) ${end})`;
  return { maskImage: mask, WebkitMaskImage: mask, maskMode: "alpha" };
}
