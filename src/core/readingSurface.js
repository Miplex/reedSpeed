// Fixed surface colors deliberately stay independent of the application theme.
export const surfaceColors = {
  original: null,
  paper: "#f7f3e8",
  warmPaper: "#f5e9d3",
  ivory: "#fffdf0",
  softYellow: "#fff9dd",
  softGray: "#ececed",
  mist: "#e7eff3",
  sage: "#e8eee3",
  sepia: "#ead8b8",
  graphite: "#22252b",
  night: "#12151c",
  custom: null,
};
export const surfaceDefaults = {
  readingSurface: "original",
  readingSurfaceColor: "#fff9dd",
  readingTextMode: "auto",
  readingTextColor: "#202538",
  surfaceOverride: false,
};
export function pickSurface(p) {
  return Object.fromEntries(
    Object.keys(surfaceDefaults)
      .filter((k) => k !== "surfaceOverride" && p[k] !== undefined)
      .map((k) => [k, p[k]]),
  );
}
export function resolveSurface(global, local = {}) {
  return {
    ...surfaceDefaults,
    ...pickSurface(global),
    ...(local.surfaceOverride ? pickSurface(local) : {}),
    surfaceOverride: local.surfaceOverride === true,
  };
}
const isColor = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
export function validSurface(p) {
  return (
    (p.readingSurface === undefined ||
      Object.hasOwn(surfaceColors, p.readingSurface)) &&
    (p.readingTextMode === undefined ||
      ["auto", "light", "dark", "custom"].includes(p.readingTextMode)) &&
    ["readingSurfaceColor", "readingTextColor"].every(
      (k) => p[k] === undefined || isColor(p[k]),
    ) &&
    (p.surfaceOverride === undefined || typeof p.surfaceOverride === "boolean")
  );
}
function luminance(color) {
  const rgb = color.startsWith("#")
    ? color
        .slice(1)
        .match(/../g)
        .map((c) => parseInt(c, 16))
    : color
        .match(/[\d.]+/g)
        ?.slice(0, 3)
        .map(Number);
  if (!rgb || rgb.length !== 3) return 0;
  return rgb
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
export function contrastRatio(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function automaticInk(background) {
  const dark = contrastRatio(background, "#171b23"),
    light = contrastRatio(background, "#f8fafc");
  if (Math.max(dark, light) >= 4.5)
    return dark >= light ? "#171b23" : "#f8fafc";
  return contrastRatio(background, "#000000") >=
    contrastRatio(background, "#ffffff")
    ? "#000000"
    : "#ffffff";
}
export function surfaceStyle(p) {
  const background =
    p.readingSurface === "original"
      ? "var(--reading-background)"
      : p.readingSurface === "custom"
        ? p.readingSurfaceColor
        : surfaceColors[p.readingSurface];
  const text =
    p.readingTextMode === "custom"
      ? p.readingTextColor
      : p.readingTextMode === "light"
        ? "#f8fafc"
        : p.readingTextMode === "dark"
          ? "#171b23"
          : p.readingSurface === "original"
            ? "var(--reading-text)"
            : automaticInk(background);
  return {
    "--reading-surface-background": background,
    "--reading-surface-text": text,
    "--reading-surface-muted":
      "color-mix(in srgb, var(--reading-surface-text) 78%, var(--reading-surface-background))",
    "--reading-surface-divider":
      "color-mix(in srgb, var(--reading-surface-text) 30%, var(--reading-surface-background))",
    "--reading-surface-selection":
      p.readingSurface === "original"
        ? "var(--reading-selection)"
        : `color-mix(in srgb, ${text} 20%, ${background})`,
    "--reading-surface-texture":
      p.readingSurface === "original" ? "var(--reading-texture)" : "none",
  };
}
