export const guideDefaults = {
  guidePosition: 38,
  guideVisible: true,
  guideDraggable: true,
  guideOpacity: 0.45,
  guideThickness: 1,
};
export function clampGuide(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}
export function guideOffset(height, percent, thickness = 1) {
  const half = Math.min(thickness / 2, height / 2);
  return Math.max(
    half,
    Math.min(height - half, (height * clampGuide(percent)) / 100),
  );
}
export const guideContentY = (scrollTop, height, percent, thickness = 1) =>
  scrollTop + guideOffset(height, percent, thickness);
export function validGuide(p) {
  return (
    (p.guidePosition === undefined ||
      (Number.isFinite(p.guidePosition) &&
        p.guidePosition >= 0 &&
        p.guidePosition <= 100)) &&
    (p.guideVisible === undefined || typeof p.guideVisible === "boolean") &&
    (p.guideDraggable === undefined || typeof p.guideDraggable === "boolean") &&
    (p.guideOpacity === undefined ||
      (Number.isFinite(p.guideOpacity) &&
        p.guideOpacity >= 0.1 &&
        p.guideOpacity <= 1)) &&
    (p.guideThickness === undefined ||
      (Number.isInteger(p.guideThickness) &&
        p.guideThickness >= 1 &&
        p.guideThickness <= 6))
  );
}
/** Pointer-type agnostic: mouse, touch and pen use the same captured gesture. */
export class GuideDrag {
  constructor() {
    this.pointer = null;
    this.value = 38;
    this.offset = 0;
  }
  start(event, bounds, value, thickness = 1) {
    if (this.pointer !== null) return false;
    this.pointer = event.pointerId;
    this.value = clampGuide(value);
    this.offset =
      event.clientY -
      bounds.top -
      guideOffset(bounds.height, this.value, thickness);
    return true;
  }
  move(event, bounds) {
    if (this.pointer !== event.pointerId || bounds.height <= 0) return null;
    this.value = clampGuide(
      ((event.clientY - bounds.top - this.offset) / bounds.height) * 100,
    );
    return this.value;
  }
  end(pointerId) {
    if (this.pointer !== pointerId) return null;
    this.pointer = null;
    return this.value;
  }
}
