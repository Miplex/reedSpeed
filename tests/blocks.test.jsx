import { readingProgress } from "../src/core/progress";
import "fake-indexeddb/auto";
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect } from "vitest";
import {
  blockDefaults,
  makeBlocks,
  blockAt,
  blockTarget,
  advanceBlocks,
  blockText,
  movingWindowStyle,
  isDiscrete,
  validBlocks,
  isMovingWindow,
} from "../src/core/blocks";
import {
  wordRanges,
  readingDefaults,
  validReadingPreferences,
  pickReadingPreferences,
} from "../src/core/prompter";
import { textParagraphs } from "../src/core/annotations";
import { TextAnalyzer, ReadingEngine } from "../src/core/reading";
import { Storage, defaults, validateBackup } from "../src/services/storage";
import BlockControls from "../src/modules/reading/BlockControls";
import BlockDisplay from "../src/modules/reading/BlockDisplay";
import Reading from "../src/modules/reading/Reading";
import { translate } from "../src/services/localization";
const base = {
  ...defaults,
  readingMode: "block",
  punctuationDelay: 0,
  scrollSpeed: 60,
};
const body =
  "First second third fourth.\n\nA whole paragraph stays together.\n\nLast two!";
const words = wordRanges(body, "en"),
  paras = textParagraphs(body);
const layouts = words.map((w, i) => ({ ...w, y: Math.floor(i / 2) * 40 }));
const build = (p = {}, h = 400) =>
  makeBlocks(words, paras, layouts, { ...base, ...p }, h, 40);
describe("Block Reading A–E", () => {
  it("preserves available chapter heading structure from shared section metadata", () => {
    const prefs = { ...base, blockVariant: "C" };
    const html = renderToString(
      <BlockDisplay
        body={body}
        words={words}
        blocks={build(prefs)}
        index={0}
        prefs={prefs}
        t={(k) => k}
        language="en"
        sections={[{ start: 0, title: "First second third fourth." }]}
      />,
    );
    expect(html).toContain('role="heading" aria-level="2"');
  });

  it("D guide masks are visual while the canonical index defines completion", () => {
    expect(isMovingWindow({ ...base, blockVariant: "D" })).toBe(true);
    for (const readingMode of ["auto", "standard", "guided"])
      expect(isMovingWindow({ ...base, readingMode, blockVariant: "D" })).toBe(
        false,
      );
    expect(readingProgress(words.length, words.length).percent).toBe(100);
  });
  it("Previous visits the first loaded paragraph before requesting an earlier window", () => {
    const b = [
      { start: 0, end: 2 },
      { start: 2, end: 62 },
      { start: 62, end: 68 },
    ];
    expect(blockTarget(b, 2, -1, 16932)).toBe(0);
    expect(blockTarget(b, 0, -1, 16932)).toBe(-1);
    expect(blockTarget(b, 0, -1, 0)).toBe(0);
  });

  for (const variant of ["A", "B", "C", "D", "E"])
    it(`${variant} partitions all source words once, in original order`, () => {
      const blocks = build({ blockVariant: variant });
      expect(blocks[0].start).toBe(0);
      expect(blocks.at(-1).end).toBe(words.length);
      const indices = blocks.flatMap((b) =>
        Array.from({ length: b.end - b.start }, (_, i) => b.start + i),
      );
      expect(indices).toEqual(words.map((_, i) => i));
      expect(blocks.map((b) => blockText(body, words, b)).join("")).toBe(body);
    });
  it("A uses measured viewport height and preserves the word anchor after reflow", () => {
    const narrow = build({ blockVariant: "A" }, 180),
      tall = build({ blockVariant: "A" }, 500);
    expect(narrow.length).toBeGreaterThan(tall.length);
    const p = 5;
    expect(narrow[blockAt(narrow, p)].start).toBeLessThanOrEqual(p);
    expect(tall[blockAt(tall, p)].end).toBeGreaterThan(p);
  });
  for (const lines of [2, 4, 6, 8, 5, 30])
    it(`B uses ${lines} actual lines including custom`, () => {
      const blocks = build({ blockVariant: "B", blockLines: lines });
      expect(blocks[0].end).toBe(Math.min(words.length, lines * 2));
    });
  it("C retains whole paragraphs, including a paragraph taller than the viewport", () => {
    expect(
      build({ blockVariant: "C" }, 100).map((b) => b.end - b.start),
    ).toEqual([4, 5, 2]);
    expect(build({ blockVariant: "C" }, 800)).toEqual(
      build({ blockVariant: "C" }, 100),
    );
  });
  it("D follows the live draggable guide variable and independently masks previous/future text", () => {
    const p = { ...base, blockVariant: "D" };
    expect(isDiscrete(p)).toBe(false);
    expect(movingWindowStyle(p).clipPath).toContain(
      "var(--mask-guide-position)",
    );
    expect(
      movingWindowStyle({ ...p, blockHidePrevious: false }).clipPath.startsWith(
        "inset(0px",
      ),
    ).toBe(true);
    expect(
      movingWindowStyle({
        ...p,
        blockHidePrevious: false,
        blockHideFuture: false,
      }),
    ).toEqual({ clipPath: "inset(0px 0px 0px 0px)" });
  });
  for (const size of [1, 2, 3])
    it(`E groups ${size} words, with a short final group`, () => {
      const blocks = build({ blockVariant: "E", blockGroupSize: size });
      expect(blocks.every((b) => b.end - b.start <= size)).toBe(true);
      expect(blocks[0].end).toBe(size);
      expect(build({ readingMode: "rsvp", blockGroupSize: size })[0].end).toBe(
        1,
      );
    });
  it("manual Next/Previous/replay use absolute indices rather than accumulating words", () => {
    const b = build({ blockVariant: "E", blockGroupSize: 3 });
    let p = 0;
    p = blockTarget(b, p, 1);
    expect(p).toBe(3);
    p = blockTarget(b, p, 1);
    expect(p).toBe(6);
    p = blockTarget(b, p, -1);
    expect(p).toBe(3);
    expect(blockTarget(b, p, 1)).toBe(6);
    expect(blockTarget(b, words.length, 1)).toBe(words.length);
    expect(blockTarget(b, 0, -1)).toBe(0);
  });
  it("A/B/C can keep the active timer running without advancing manual blocks", () => {
    for (const variant of ["A", "B", "C"])
      expect(
        advanceBlocks(0, 0, 50, words, build({ blockVariant: variant }), {
          ...base,
          blockVariant: variant,
        }),
      ).toEqual({ position: 0, wait: 0 });
  });
  it("auto pages honor delay and changing WPM preserves the in-flight word index", () => {
    const p = { ...base, blockVariant: "C", blockAuto: true, blockDelay: 2 };
    const b = build(p);
    let state = advanceBlocks(0, 0, 4, words, b, p);
    expect(state).toEqual({ position: 4, wait: 2 });
    state = advanceBlocks(state.position, state.wait, 1, words, b, {
      ...p,
      scrollSpeed: 120,
    });
    expect(state).toEqual({ position: 4, wait: 1 });
    state = advanceBlocks(state.position, state.wait, 1.5, words, b, {
      ...p,
      scrollSpeed: 120,
    });
    expect(state.position).toBe(5);
  });
  it("RSVP groups add punctuation beats, stop at the end and never wrap automatically", () => {
    const p = {
      ...base,
      blockVariant: "E",
      blockGroupSize: 2,
      punctuationDelay: 1,
    };
    const b = build(p);
    expect(advanceBlocks(3, 0, 1, words, b, p).position).toBe(3.5);
    const end = advanceBlocks(0, 0, 500, words, b, p);
    expect(end.position).toBe(words.length);
    expect(advanceBlocks(end.position, 0, 10, words, b, p).position).toBe(
      words.length,
    );
  });
  it("pause/reopen retains active time and cursor independently from target WPM", () => {
    let now = 0;
    const e = new ReadingEngine(
      { wordPosition: 5, readingPreferences: { ...base, blockVariant: "E" } },
      () => now,
    );
    e.resume();
    now = 2000;
    e.pause();
    now = 12000;
    expect(e.snapshot().elapsed).toBe(2000);
    const restored = new ReadingEngine(e.snapshot(), () => now);
    expect(restored.timer.started).toBe(null);
    expect(restored.draft.wordPosition).toBe(5);
  });
  it("all variants keep Arabic word order and analyzer counts", () => {
    const body = "كتابٌ جميل.\n\nهذا نص عربي طويل مع علامات، وفواصل!",
      w = wordRanges(body, "ar");
    expect(w.length).toBe(TextAnalyzer.analyze(body, "ar").words);
    for (const blockVariant of ["A", "B", "C", "D", "E"]) {
      const b = makeBlocks(
        w,
        textParagraphs(body),
        w.map((x, i) => ({ ...x, y: Math.floor(i / 3) * 40 })),
        { ...base, blockVariant },
      );
      expect(b.map((x) => blockText(body, w, x)).join("")).toBe(body);
    }
  });
  it("handles a large window at a nonzero global word offset without gaps", () => {
    const body = "word ".repeat(20000),
      w = wordRanges(body);
    const b = makeBlocks(
      w,
      textParagraphs(body),
      w.map((x, i) => ({ ...x, y: Math.floor(i / 8) * 40 })),
      { ...base, blockVariant: "B", blockLines: 8 },
    );
    const baseWord = 80000;
    let global = baseWord;
    for (const block of b) {
      expect(baseWord + block.start).toBe(global);
      global = baseWord + block.end;
    }
    expect(global).toBe(100000);
  });
  it("validates optional settings and preserves legacy modes and preferences", () => {
    expect(validBlocks({})).toBe(true);
    for (const readingMode of ["auto", "standard", "guided", "rsvp", "block"])
      expect(validReadingPreferences({ ...base, readingMode })).toBe(true);
    for (const patch of [
      { blockVariant: "F" },
      { blockLines: 0 },
      { blockLines: 1.5 },
      { blockGroupSize: 4 },
      { blockDelay: NaN },
      { blockWindowHeight: 40 },
      { blockAuto: 1 },
    ])
      expect(validBlocks(patch)).toBe(false);
    expect(
      pickReadingPreferences({ ...base, theme: "dark", unknown: 2 }),
    ).not.toHaveProperty("theme");
  });
  it("saves mode/variant/cursor/time per document and through backup without a DB migration", async () => {
    const a = new Storage("blocks-a-" + crypto.randomUUID()),
      b = new Storage("blocks-b-" + crypto.randomUUID());
    try {
      const readingPreferences = {
        ...base,
        blockVariant: "E",
        blockGroupSize: 3,
        scrollSpeed: 270,
      };
      await a.saveSettings(readingPreferences);
      await a.draft({
        id: "draft",
        textId: "one",
        stage: "reading",
        wordPosition: 17,
        elapsed: 12000,
        readingPreferences,
        blockWait: 0,
        blockPosition: { index: 5, startWord: 15 },
      });
      await a.patchTextState("one", {
        readingPreferences,
        readingResume: {
          wordPosition: 17,
          elapsed: 12000,
          readingPreferences,
          sourceIdentity: "cp1",
        },
      });
      await a.patchTextState("two", {
        readingPreferences: { ...base, blockVariant: "C" },
      });
      a.db.close();
      await a.db.open();
      const backup = await a.export();
      expect(() => validateBackup(backup)).not.toThrow();
      await b.import(backup);
      expect(await b.draft()).toMatchObject({
        wordPosition: 17,
        elapsed: 12000,
        readingPreferences: { blockVariant: "E", scrollSpeed: 270 },
      });
      expect(
        (await b.db.textStates.get("two")).readingPreferences.blockVariant,
      ).toBe("C");
      const bad = structuredClone(backup);
      bad.settings.find(
        (s) => s.id === "draft",
      ).value.readingPreferences.blockGroupSize = 4;
      expect(() => validateBackup(bad)).toThrow();
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
  for (const variant of ["A", "B", "C", "D", "E"])
    it(`${variant} exposes only relevant settings in RU/EN/TR`, () => {
      for (const lang of ["ru", "en", "tr"]) {
        const t = (k) => translate(lang, k),
          prefs = { ...base, blockVariant: variant };
        const html = renderToString(
          <BlockControls prefs={prefs} updateSettings={() => {}} t={t} />,
        );
        expect(html).toContain(t("block" + variant + "Hint"));
        expect(html.includes(t("blockGroupSize"))).toBe(variant === "E");
        expect(html.includes(t("blockWindowLines"))).toBe(variant === "D");
        expect(html.includes(t("blockLines"))).toBe(variant === "B");
      }
    });
  for (const [locale, titles] of [
    [
      "ru",
      [
        "Постраничное чтение",
        "Чтение строками",
        "Чтение абзацами",
        "Окно фокуса",
        "Групповое чтение",
      ],
    ],
    [
      "en",
      [
        "Page Reading",
        "Line Blocks",
        "Paragraph Reading",
        "Focus Window",
        "Group Reading (RSVP)",
      ],
    ],
    [
      "tr",
      [
        "Sayfa Sayfa Okuma",
        "Satır Grupları",
        "Paragraf Okuma",
        "Odak Penceresi",
        "Kelime Grupları",
      ],
    ],
  ])
    it(`${locale} exposes the new names without ID prefixes, accessible descriptions and five distinct previews`, () => {
      const t = (key) => translate(locale, key);
      for (const selected of ["A", "B", "C", "D", "E"]) {
        const html = renderToString(
          <BlockControls
            prefs={{ ...base, blockVariant: selected }}
            updateSettings={() => {}}
            t={t}
          />,
        );
        expect(
          [...html.matchAll(/<strong[^>]*>(.*?)<\/strong>/g)].map((m) => m[1]),
        ).toEqual(titles);
        expect((html.match(/aria-pressed="true"/g) || []).length).toBe(1);
        expect(html).toMatch(
          new RegExp(`variant-${selected}[^>]*aria-pressed="true"`),
        );
        expect((html.match(/aria-describedby=/g) || []).length).toBe(5);
        expect(
          [...html.matchAll(/data-preview="(.*?)"/g)].map((m) => m[1]),
        ).toEqual(["A", "B", "C", "D", "E"]);
        for (const id of ["A", "B", "C", "D", "E"])
          expect(html).toContain(t(`block${id}Hint`));
      }
    });
  it("renders mobile-friendly RTL blocks and keeps legacy reader branches intact", () => {
    const t = (k) => translate("en", k),
      prefs = { ...base, blockVariant: "C" };
    const html = renderToString(
      <BlockDisplay
        body={body}
        words={words}
        blocks={build(prefs)}
        index={0}
        prefs={prefs}
        t={t}
        language="ar"
      />,
    );
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("block-display-C");
    for (const readingMode of ["auto", "standard"]) {
      const html = renderToString(
        <Reading
          text={{ id: "one", body, title: "Title", language: "en" }}
          draft={{ id: "draft" }}
          settings={{ ...defaults, readingMode }}
          updateSettings={() => {}}
          t={t}
        />,
      );
      expect(html).not.toContain('class="block-display');
      expect(html).toContain('value="block"');
      expect(html).toContain('value="rsvp"');
    }
  });
});
