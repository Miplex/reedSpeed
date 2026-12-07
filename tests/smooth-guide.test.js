import { describe, it, expect } from "vitest";
import { smoothGuideY } from "../src/modules/reading/smoothGuideY";
import {
  validDocumentPreferences,
  pickReadingPreferences,
} from "../src/core/prompter";
const geometry = [
  { beat: 0, y: 100 },
  { beat: 3, y: 130 },
  { beat: 8, y: 170 },
  { beat: 10, y: 210 },
];
describe("Optional smooth teleprompter projection", () => {
  it("passes through measured lines, clamps bounds and handles empty geometry", () => {
    expect(smoothGuideY([], 4)).toBe(0);
    expect(smoothGuideY(geometry, -3)).toBe(100);
    expect(smoothGuideY(geometry, 20)).toBe(210);
    for (const p of geometry) expect(smoothGuideY(geometry, p.beat)).toBe(p.y);
  });
  it("moves only upward in document coordinates, without overshooting", () => {
    let previous = 100;
    for (let beat = 0; beat <= 10; beat += 0.01) {
      const y = smoothGuideY(geometry, beat);
      expect(y).toBeGreaterThanOrEqual(previous);
      expect(y).toBeLessThanOrEqual(210);
      previous = y;
    }
  });
  it("keeps velocity continuous across uneven line intervals", () => {
    const h = 0.0001;
    for (const b of [3, 8]) {
      const left =
        (smoothGuideY(geometry, b) - smoothGuideY(geometry, b - h)) / h;
      const right =
        (smoothGuideY(geometry, b + h) - smoothGuideY(geometry, b)) / h;
      expect(left).toBeCloseTo(right, 2);
    }
  });
  it("does not mutate tracking geometry and supports persisted old/new preferences", () => {
    const before = JSON.stringify(geometry);
    smoothGuideY(geometry, 4);
    expect(JSON.stringify(geometry)).toBe(before);
    expect(validDocumentPreferences({})).toBe(true);
    expect(validDocumentPreferences({ guidedMotion: "smooth" })).toBe(true);
    expect(validDocumentPreferences({ guidedMotion: "other" })).toBe(false);
    expect(pickReadingPreferences({ guidedMotion: "smooth" })).toEqual({
      guidedMotion: "smooth",
    });
  });
});
