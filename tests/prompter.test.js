import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import {
  buildGeometry,
  interpolate,
  wordsAtLine,
  wordRanges,
  clampSpeed,
  validReadingPreferences,
} from "../src/core/prompter";
import { validateBackup, defaults, Storage } from "../src/services/storage";
import { ReadingEngine, TextAnalyzer } from "../src/core/reading";
import { joinSections } from "../src/services/documents";
import { snapshotText } from "../src/core/history";

const words = [
  { y: 40, punctuation: 0 },
  { y: 40, punctuation: 1 },
  { y: 80, punctuation: 0 },
  { y: 80, punctuation: 0 },
];
describe("Teleprompter geometry", () => {
  it("groups real line coordinates and counts at the control line without duplicates", () => {
    const g = buildGeometry(words, 20, 0);
    expect(g).toEqual([
      { y: 30, word: 0, beat: 0 },
      { y: 40, word: 2, beat: 2 },
      { y: 80, word: 4, beat: 4 },
    ]);
    expect(wordsAtLine(g, 39)).toBe(0);
    expect(wordsAtLine(g, 40)).toBe(2);
    expect(wordsAtLine(g, 40)).toBe(2);
    expect(wordsAtLine(g, 80)).toBe(4);
    expect(wordsAtLine(g, 40)).toBe(2);
  });
  it("uses per-line distances rather than a constant pixels per second", () => {
    const g = buildGeometry(words, 20, 0);
    expect(interpolate(g, 1, "beat", "y")).toBe(35);
    expect(interpolate(g, 3, "beat", "y")).toBe(60);
  });
  it("preserves semantic position through font and viewport reflow", () => {
    const a = buildGeometry(words, 20, 0),
      b = buildGeometry(
        words.map((w, i) => ({ ...w, y: 100 + i * 60 })),
        40,
        0,
      );
    const position = interpolate(a, 3, "beat", "word");
    const next = interpolate(b, position, "word", "beat");
    expect(interpolate(b, next, "beat", "word")).toBe(position);
    expect(interpolate(b, next, "beat", "y")).toBe(220);
  });
  it("adds punctuation time without adding words and supports live speed changes", () => {
    expect(buildGeometry(words, 20, 1).at(-1).beat).toBe(5);
    expect(buildGeometry(words, 20, 1).at(-1).word).toBe(4);
    expect(clampSpeed(20)).toBe(50);
    expect(clampSpeed(1200)).toBe(1000);
    expect(clampSpeed(230)).toBe(230);
  });
  it("handles empty and single-word texts and clamps seeking", () => {
    const g = buildGeometry([{ y: 25, punctuation: 0 }], 20, 0);
    expect(interpolate(g, 100, "word", "beat")).toBe(1);
    expect(interpolate(g, -1, "word", "beat")).toBe(0);
    expect(wordsAtLine(buildGeometry([]), 0)).toBe(0);
  });
  for (const [language, body] of [
    ["ru", "Привет, мир! 📖 Ещё текст."],
    ["en", "A book, a thought."],
    ["tr", "İstanbul’da güzel bir gün."],
    ["ar", "نافذة على الحي، كتاب جديد."],
    ["en", "Cafe\u0301 with a book."],
  ])
    it(`segments ${language} without changing raw offsets`, () => {
      const ranges = wordRanges(body, language);
      expect(ranges.length).toBe(TextAnalyzer.analyze(body, language).words);
      for (const r of ranges)
        expect([...body.slice(0, r.start)].length).toBe(r.offset);
    });
});
describe("Reading preferences and source metadata", () => {
  it("accepts old preferences and all new backgrounds, rejecting malformed values", () => {
    for (const background of [
      "paper",
      "sepia",
      "mist",
      "sage",
      "softGray",
      "graphite",
    ])
      expect(() =>
        validateBackup({
          version: 1,
          texts: [],
          sessions: [],
          answers: [],
          settings: [
            {
              id: "preferences",
              value: { ...defaults, background, fontSize: 36, lineHeight: 1.8 },
            },
          ],
        }),
      ).not.toThrow();
    expect(validReadingPreferences({ scrollSpeed: 1001 })).toBe(false);
    expect(validReadingPreferences({ textAlign: "invalid" })).toBe(false);
  });
  it("persists geometry preferences and word position after reopening the database", async () => {
    const s = new Storage(`prompter-${crypto.randomUUID()}`);
    try {
      await s.saveSettings({
        ...defaults,
        background: "sage",
        mirror: true,
        scrollSpeed: 300,
        textWidth: 520,
      });
      await s.draft({
        id: "draft",
        textId: "text",
        stage: "reading",
        elapsed: 2000,
        wordPosition: 17.5,
        scroll: 20,
      });
      s.db.close();
      await s.db.open();
      expect((await s.settings()).mirror).toBe(true);
      expect((await s.draft()).wordPosition).toBe(17.5);
      const backup = await s.export();
      expect(() => validateBackup(backup)).not.toThrow();
    } finally {
      await s.db.delete();
    }
  });
  it("joins chapters and pages with stable Unicode offsets and snapshots metadata", () => {
    const value = joinSections([
      { title: "أول", body: "كتاب 📖" },
      { title: "Second", body: "A book", page: 2 },
    ]);
    expect(value.sections[1].start).toBe(8);
    const snap = snapshotText({
      id: "t",
      title: "Book",
      body: value.body,
      language: "ar",
      category: "personal",
      difficulty: "beginner",
      questions: [],
      sections: value.sections,
      sourceFormat: "epub",
    });
    value.sections[0].title = "Changed";
    expect(snap.sections[0].title).toBe("أول");
    expect(snap.sourceFormat).toBe("epub");
  });
  it("keeps extracted text beyond the former length limit without truncating", () => {
    expect(
      joinSections([{ body: "a".repeat(100001), title: "Big" }]).body.length,
    ).toBe(100001);
  });
});

it("restarts the reading position and timer without changing the source or session ID", () => {
  let now = 0;
  const engine = new ReadingEngine(
    {
      id: "same",
      textId: "source",
      elapsed: 2000,
      wordPosition: 10,
      scroll: 30,
    },
    () => now,
  );
  engine.resume();
  now = 1000;
  engine.restart();
  expect(engine.snapshot()).toMatchObject({
    id: "same",
    textId: "source",
    elapsed: 0,
    wordPosition: 0,
    scroll: 0,
  });
  now = 2000;
  expect(engine.timer.seconds()).toBe(0);
  engine.resume();
  now = 3000;
  expect(engine.timer.seconds()).toBe(1);
});
