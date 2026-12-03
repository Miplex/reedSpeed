import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import { blockAt, blockText, makeBlocks } from "../src/core/blocks";
import {
  navigationTarget,
  hasBlockNavigation,
  swipeDirection,
} from "../src/core/blockNavigation";
import {
  surfaceDefaults,
  surfaceColors,
  resolveSurface,
  surfaceStyle,
  contrastRatio,
  automaticInk,
  validSurface,
} from "../src/core/readingSurface";
import {
  wordRanges,
  validDocumentPreferences,
  pickReadingPreferences,
} from "../src/core/prompter";
import { textParagraphs } from "../src/core/annotations";
import { defaults, Storage, validateBackup } from "../src/services/storage";
describe("Block A–C navigation", () => {
  const body =
    "Title.\n\nFirst paragraph has five words.\n\n• List item one.\n\n• List item two.\n\n" +
    "Long paragraph. ".repeat(70);
  const words = wordRanges(body),
    paragraphs = textParagraphs(body);
  for (const variant of ["A", "B", "C"])
    it(`${variant}: first/next/previous/last partition text exactly and never wrap`, () => {
      const blocks = makeBlocks(
        words,
        paragraphs,
        words.map((w, i) => ({ ...w, y: Math.floor(i / 4) * 38 })),
        {
          ...defaults,
          readingMode: "block",
          blockVariant: variant,
          blockLines: 3,
        },
        360,
        38,
      );
      let p = navigationTarget(blocks, 17, "first");
      expect(p).toBe(0);
      const visited = [];
      for (let i = 0; i < blocks.length; i++) {
        expect(blockAt(blocks, p)).toBe(i);
        visited.push(blockText(body, words, blocks[i]));
        p = navigationTarget(blocks, p, "next");
      }
      expect(visited.join("")).toBe(body);
      expect(p).toBe(blocks.at(-1).start);
      for (let i = blocks.length - 1; i > 0; i--) {
        // Previous means the prior block, even after entering the current block.
        p = navigationTarget(blocks, p + 0.25, "previous");
        expect(p).toBe(blocks[i - 1].start);
      }
      expect(navigationTarget(blocks, p, "previous")).toBe(0);
      expect(navigationTarget(blocks, p, "last")).toBe(blocks.at(-1).start);
      expect(blocks.at(-1).end).toBe(words.length);
    });
  it("keeps D/E and every non-block mode on their existing navigation", () => {
    for (const readingMode of ["standard", "auto", "guided", "rsvp", "block"])
      for (const blockVariant of ["A", "B", "C", "D", "E"])
        expect(hasBlockNavigation({ readingMode, blockVariant })).toBe(
          readingMode === "block" && ["A", "B", "C"].includes(blockVariant),
        );
    expect(navigationTarget([], 0, "last")).toBe(0);
  });
  it("recognizes horizontal swipes and rejects vertical/diagonal/short motions", () => {
    const a = { x: 200, y: 200 };
    expect(swipeDirection(a, { x: 100, y: 210 })).toBe("next");
    expect(swipeDirection(a, { x: 300, y: 210 })).toBe("previous");
    for (const b of [
      { x: 200, y: 300 },
      { x: 180, y: 210 },
      { x: 130, y: 280 },
    ])
      expect(swipeDirection(a, b)).toBe(null);
  });
});
describe("Independent reading surface", () => {
  it("implements document > global > Original priority without freezing inherited settings in a session", () => {
    expect(resolveSurface({}).readingSurface).toBe("original");
    const global = { ...surfaceDefaults, readingSurface: "softYellow" };
    const local = {
      ...surfaceDefaults,
      readingSurface: "night",
      surfaceOverride: true,
    };
    expect(resolveSurface(global, local).readingSurface).toBe("night");
    expect(
      resolveSurface(global, { ...local, surfaceOverride: false })
        .readingSurface,
    ).toBe("softYellow");
    expect(
      resolveSurface(
        { ...global, readingSurface: "sage" },
        { ...global, surfaceOverride: false },
      ).readingSurface,
    ).toBe("sage");
  });
  it("matches the yellow reference and limits styles to surface variables", () => {
    expect(surfaceColors.softYellow).toBe("#fff9dd");
    const style = surfaceStyle({
      ...surfaceDefaults,
      readingSurface: "softYellow",
    });
    expect(style["--reading-surface-background"]).toBe("#fff9dd");
    expect(
      Object.keys(style).every((k) => k.startsWith("--reading-surface-")),
    ).toBe(true);
    expect(style).not.toHaveProperty("--background");
    expect(style).not.toHaveProperty("--reading-control-background");
    expect(surfaceStyle(surfaceDefaults)["--reading-surface-background"]).toBe(
      "var(--reading-background)",
    );
  });
  it("automatic ink meets 4.5:1 on every palette and custom middle grays", () => {
    for (const bg of [
      ...Object.values(surfaceColors).filter(Boolean),
      "#777777",
      "#888888",
      "#ff0000",
      "#00ff00",
      "#0000ff",
    ])
      expect(contrastRatio(bg, automaticInk(bg))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
  });
  it("validates optional colors/preferences, including legacy backups", () => {
    expect(validDocumentPreferences({})).toBe(true);
    expect(validDocumentPreferences(surfaceDefaults)).toBe(true);
    for (const p of [
      { readingSurface: "missing" },
      { readingSurfaceColor: "red" },
      { readingTextColor: "#fff" },
      { readingTextMode: "bad" },
      { surfaceOverride: 1 },
      { blockSwipes: 1 },
    ])
      expect(validDocumentPreferences(p)).toBe(false);
    expect(
      validSurface({
        readingSurface: "custom",
        readingSurfaceColor: "#123ABC",
      }),
    ).toBe(true);
    expect(
      pickReadingPreferences({
        ...surfaceDefaults,
        blockSwipes: false,
        theme: "dark",
      }),
    ).toMatchObject({ ...surfaceDefaults, blockSwipes: false });
  });
  it("persists defaults, per-document overrides, cursor and swipes through backup with the existing database", async () => {
    const a = new Storage("surface-a-" + crypto.randomUUID()),
      b = new Storage("surface-b-" + crypto.randomUUID());
    try {
      await a.saveSettings({ ...defaults, readingSurface: "softYellow" });
      const readingPreferences = {
        ...surfaceDefaults,
        surfaceOverride: true,
        readingSurface: "custom",
        readingSurfaceColor: "#002244",
        readingTextMode: "custom",
        readingTextColor: "#eeeeee",
        blockSwipes: false,
      };
      await a.draft({
        id: "draft",
        textId: "one",
        stage: "reading",
        wordPosition: 19.5,
        elapsed: 4500,
        readingPreferences,
      });
      await a.patchTextState("one", {
        readingPreferences,
        readingResume: {
          wordPosition: 19.5,
          elapsed: 4500,
          readingPreferences,
          sourceIdentity: "source",
        },
      });
      const backup = await a.export();
      expect(() => validateBackup(backup)).not.toThrow();
      await b.import(backup);
      expect((await b.settings()).readingSurface).toBe("softYellow");
      expect(await b.draft()).toMatchObject({
        wordPosition: 19.5,
        readingPreferences,
      });
      expect((await b.db.textStates.get("one")).readingResume).toMatchObject({
        wordPosition: 19.5,
        readingPreferences,
      });
      expect(b.db.verno).toBe(3);
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
});
