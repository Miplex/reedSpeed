import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import {
  GuideDrag,
  clampGuide,
  guideOffset,
  guideContentY,
  validGuide,
  guideDefaults,
} from "../src/core/guide";
import {
  buildGeometry,
  wordsAtLine,
  validReadingPreferences,
} from "../src/core/prompter";
import { ReadingEngine } from "../src/core/reading";
import { Storage, defaults, validateBackup } from "../src/services/storage";
const bounds = { top: 100, height: 400 };
describe("Draggable reading guide", () => {
  for (const pointerType of ["mouse", "touch", "pen"])
    it(`uses the same captured vertical gesture for ${pointerType}`, () => {
      const drag = new GuideDrag();
      expect(
        drag.start(
          { pointerId: 1, pointerType, clientY: 260, clientX: 20 },
          bounds,
          40,
        ),
      ).toBe(true);
      expect(
        drag.move(
          { pointerId: 1, pointerType, clientY: 360, clientX: 900 },
          bounds,
        ),
      ).toBe(65);
      expect(drag.end(1)).toBe(65);
      expect(drag.pointer).toBe(null);
    });
  it("clamps both viewport boundaries and does not jump when grabbing the handle off-center", () => {
    const drag = new GuideDrag();
    drag.start({ pointerId: 2, clientY: 272 }, bounds, 40);
    expect(drag.move({ pointerId: 2, clientY: 272 }, bounds)).toBe(40);
    expect(drag.move({ pointerId: 2, clientY: -1000 }, bounds)).toBe(0);
    expect(drag.move({ pointerId: 2, clientY: 5000 }, bounds)).toBe(100);
    expect(guideOffset(400, 0, 6)).toBe(3);
    expect(guideOffset(400, 100, 6)).toBe(397);
  });
  it("ignores other pointers and ends cancellation/lost capture exactly once", () => {
    const drag = new GuideDrag();
    drag.start({ pointerId: 1, clientY: 260 }, bounds, 40);
    expect(drag.start({ pointerId: 2, clientY: 400 }, bounds, 40)).toBe(false);
    expect(drag.move({ pointerId: 2, clientY: 400 }, bounds)).toBe(null);
    expect(drag.end(2)).toBe(null);
    expect(drag.end(1)).toBe(40);
    expect(drag.end(1)).toBe(null);
    expect(drag.start({ pointerId: 3, clientY: 300 }, bounds, 50)).toBe(true);
  });
  it("recomputes absolute word crossings forward and backward without duplicate counts", () => {
    const geometry = buildGeometry(
      [
        { y: 120, punctuation: 0 },
        { y: 180, punctuation: 0 },
        { y: 240, punctuation: 0 },
        { y: 300, punctuation: 0 },
      ],
      30,
      0,
    );
    const count = (p) => wordsAtLine(geometry, guideContentY(0, 400, p));
    expect(count(25)).toBe(0);
    expect(count(50)).toBe(2);
    expect(count(75)).toBe(4);
    expect(count(50)).toBe(2);
    expect(count(75)).toBe(4);
    expect(count(75)).toBe(4);
  });
  it("keeps the same percentage when the viewport or footer changes height", () => {
    for (const height of [200, 400, 800])
      expect(guideOffset(height, 65)).toBe(height * 0.65);
    expect(guideContentY(700, 400, 50)).toBe(900);
    expect(guideContentY(700, 200, 50)).toBe(800);
  });
  it("does not mutate playback position, target speed or the active timer during movement", () => {
    let now = 0;
    const engine = new ReadingEngine(
      { id: "reading", wordPosition: 42, scroll: 25, elapsed: 5000 },
      () => now,
    );
    engine.resume();
    const drag = new GuideDrag(),
      scrollTop = 700,
      targetWpm = 240;
    drag.start({ pointerId: 1, clientY: 260 }, bounds, 40);
    now = 1000;
    drag.move({ pointerId: 1, clientY: 400 }, bounds);
    drag.end(1);
    expect(engine.snapshot()).toMatchObject({
      wordPosition: 42,
      scroll: 25,
      elapsed: 6000,
    });
    expect(engine.timer.started).not.toBe(null);
    expect(scrollTop).toBe(700);
    expect(targetWpm).toBe(240);
  });
  it("validates optional preferences while accepting old backups/defaults", () => {
    expect(validGuide({})).toBe(true);
    expect(
      validReadingPreferences({
        ...defaults,
        ...guideDefaults,
        guidePosition: 75,
        guideThickness: 6,
        guideOpacity: 0.1,
      }),
    ).toBe(true);
    for (const patch of [
      { guidePosition: 101 },
      { guidePosition: NaN },
      { guideOpacity: 0 },
      { guideThickness: 1.5 },
      { guideVisible: "yes" },
      { guideDraggable: 1 },
    ])
      expect(validGuide(patch)).toBe(false);
    expect(clampGuide(-1)).toBe(0);
    expect(clampGuide(110)).toBe(100);
  });
  it("restores percent, visibility and styling after reopen and backup round-trip", async () => {
    const a = new Storage("guide-a-" + crypto.randomUUID()),
      b = new Storage("guide-b-" + crypto.randomUUID());
    try {
      await a.saveSettings({
        ...defaults,
        guidePosition: 65,
        guideVisible: false,
        guideDraggable: false,
        guideOpacity: 0.3,
        guideThickness: 4,
      });
      a.db.close();
      await a.db.open();
      expect((await a.settings()).guidePosition).toBe(65);
      const backup = await a.export();
      expect(() => validateBackup(backup)).not.toThrow();
      await b.import(backup);
      expect(await b.settings()).toMatchObject({
        guidePosition: 65,
        guideVisible: false,
        guideDraggable: false,
        guideOpacity: 0.3,
        guideThickness: 4,
      });
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
});
