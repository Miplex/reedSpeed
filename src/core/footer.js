export const footerDefaults = {
  footerMode: "compact",
  footerHeight: 200,
  footerOpacity: 1,
  footerAutoHide: false,
  fullscreenHideHeader: false,
};
export const footerModes = ["expanded", "compact", "hidden"];
export function footerBounds(viewportHeight, mode = "expanded") {
  const min = mode === "compact" ? 208 : 280;
  return {
    min: Math.min(min, viewportHeight * 0.45),
    max: Math.max(
      Math.min(min, viewportHeight * 0.45),
      Math.min(420, viewportHeight * 0.55),
    ),
  };
}
export function footerHeight(value, viewportHeight, mode = "expanded") {
  const { min, max } = footerBounds(viewportHeight, mode);
  return Math.max(min, Math.min(max, Number(value) || min));
}
export function validFooter(p) {
  return (
    (p.footerMode === undefined || footerModes.includes(p.footerMode)) &&
    (p.footerHeight === undefined ||
      (Number.isFinite(p.footerHeight) && p.footerHeight >= 0)) &&
    (p.footerOpacity === undefined ||
      (Number.isFinite(p.footerOpacity) &&
        p.footerOpacity >= 0.35 &&
        p.footerOpacity <= 1)) &&
    (p.footerAutoHide === undefined || typeof p.footerAutoHide === "boolean") &&
    (p.fullscreenHideHeader === undefined ||
      typeof p.fullscreenHideHeader === "boolean")
  );
}
