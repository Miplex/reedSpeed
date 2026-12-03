import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { textParagraphs } from "../src/core/annotations";
import { wordRanges, buildGeometry, interpolate } from "../src/core/prompter";
import {
  makeBlocks,
  blockText,
  blockAt,
  blockTarget,
  isDiscrete,
} from "../src/core/blocks";
import { ReadingEngine, TextAnalyzer } from "../src/core/reading";
import { readingProgress } from "../src/core/progress";
import corpus from "../qa/arabic-corpus.json";
import { defaults } from "../src/services/storage";
import { arabicProjection } from "../src/core/arabic";
import BlockDisplay from "../src/modules/reading/BlockDisplay";
const inputs = [
  "Title\r\n\r\nFirst paragraph.\r\n \t\r\nSecond paragraph.",
  "📖 Header\n\n\nFirst paragraph.\n \nLast one.",
  "أَحْمَدُ يَقْرَأُ.\r\n\r\nSecond ١٢٣، paragraph!",
  "First line\r\nSecond line",
  "One\r\rTwo",
];
describe("Release paragraph and offset regressions", () => {
  for (const body of inputs)
    it(`preserves original separators and raw/codepoint offsets: ${JSON.stringify(body.slice(0, 25))}`, () => {
      const parts = textParagraphs(body);
      expect(parts.map((p) => p.body + p.separator).join("")).toBe(body);
      for (const p of parts) {
        expect(body.slice(p.utfStart, p.utfEnd)).toBe(p.body);
        expect([...body.slice(0, p.utfStart)].length).toBe(p.start);
      }
      if (body === "First line\r\nSecond line") expect(parts).toHaveLength(1);
      else expect(parts.length).toBeGreaterThan(1);
    });
  it("C treats CRLF and spaced blank lines as paragraph boundaries without losing words", () => {
    const body = inputs[0],
      words = wordRanges(body),
      parts = textParagraphs(body),
      prefs = { ...defaults, readingMode: "block", blockVariant: "C" };
    const blocks = makeBlocks(words, parts, [], prefs);
    expect(blocks.map((b) => b.end - b.start)).toEqual([1, 2, 2]);
    expect(blocks.map((b) => blockText(body, words, b)).join("")).toBe(body);
  });
  it("block display headings and Arabic source maps stay aligned after CRLF separators", () => {
    const body = "Title\r\n\r\nأَحْمَدُ يَقْرَأُ.",
      words = wordRanges(body, "ar"),
      prefs = {
        ...defaults,
        readingMode: "block",
        blockVariant: "C",
        arabicHarakat: "without",
      };
    const blocks = makeBlocks(words, textParagraphs(body), [], prefs);
    const html = renderToString(
      <BlockDisplay
        body={body}
        words={words}
        blocks={blocks}
        index={1}
        prefs={prefs}
        language="ar"
        t={(k) => k}
        sections={[{ start: 9, title: "أَحْمَدُ يَقْرَأُ." }]}
      />,
    );
    expect(html).toContain('role="heading"');
    expect(html).toContain("أحمد يقرأ.");
    for (const p of textParagraphs(body)) {
      const projected = arabicProjection(p.body, "ar", "without");
      for (const word of words.filter(
        (w) => w.start >= p.utfStart && w.end <= p.utfEnd,
      ))
        expect(projected.toDisplay(word.end - p.utfStart)).toBeLessThanOrEqual(
          projected.text.length,
        );
    }
  });
});

describe("Release matrix: nine views × three document lengths", () => {
  for (const total of [11, 660, 29700]) {
    const body = Array.from(
      { length: total },
      (_, i) =>
        `${i % 33 === 0 && i ? "\r\n \r\n" : ""}${i === 2 ? "a".repeat(900) : `word${i}`}${i % 7 === 0 ? "!?" : ","}`,
    ).join(" ");
    const words = wordRanges(body),
      paragraphs = textParagraphs(body);
    for (const mode of [
      "standard",
      "auto",
      "guided",
      "rsvp",
      "A",
      "B",
      "C",
      "D",
      "E",
    ])
      it(`${mode}: ${total} words, order, endpoints, reflow, rewind and paused restoration`, () => {
        const prefs = {
          ...defaults,
          readingMode: mode.length === 1 ? "block" : mode,
          blockVariant: mode.length === 1 ? mode : "A",
        };
        expect(words.length).toBe(total);
        const layout = words.map((w, i) => ({
          ...w,
          y: Math.floor(i / 8) * 38,
        }));
        const geometry = buildGeometry(layout, 38, prefs.punctuationDelay);
        const blocks = makeBlocks(words, paragraphs, layout, prefs);
        if (isDiscrete(prefs)) {
          expect(blocks.map((b) => blockText(body, words, b)).join("")).toBe(
            body,
          );
          let cursor = 0,
            covered = 0;
          for (const block of blocks) {
            expect(block.start).toBe(covered);
            const next = blockTarget(blocks, cursor, 1);
            expect(next).toBe(block.end);
            covered = cursor = next;
          }
          expect(covered).toBe(total);
          const previous = blockTarget(blocks, total, -1);
          expect(blockTarget(blocks, previous, 1)).toBe(total);
          expect(readingProgress(previous, total).read).toBe(previous);
        } else {
          expect(interpolate(geometry, 0, "word", "beat")).toBe(0);
          expect(
            interpolate(geometry, geometry.at(-1).beat, "beat", "word"),
          ).toBe(total);
        }
        const position = Math.floor(total / 2) + 0.5;
        const reflow = makeBlocks(
          words,
          paragraphs,
          words.map((w, i) => ({ ...w, y: Math.floor(i / 3) * 52 })),
          prefs,
          220,
          52,
        );
        expect(reflow[blockAt(reflow, position)].start).toBeLessThanOrEqual(
          position,
        );
        expect(reflow[blockAt(reflow, position)].end).toBeGreaterThan(position);
        let now = 0;
        const engine = new ReadingEngine(
          { wordPosition: position, elapsed: 2000, readingPreferences: prefs },
          () => now,
        );
        engine.resume();
        now = 1000;
        engine.pause();
        now = 60000;
        const restored = new ReadingEngine(
          JSON.parse(JSON.stringify(engine.snapshot())),
          () => now,
        );
        expect(restored.snapshot()).toMatchObject({
          wordPosition: position,
          elapsed: 3000,
          readingPreferences: prefs,
        });
        expect(restored.timer.started).toBeNull();
        expect(readingProgress(total, total)).toMatchObject({
          read: total,
          remaining: 0,
          percent: 100,
        });
        restored.restart();
        expect(restored.snapshot()).toMatchObject({
          wordPosition: 0,
          elapsed: 0,
        });
      });
  }
});

describe("Extended Arabic corpus: immutable source and offset maps", () => {
  for (const [name, original] of corpus)
    it(`${name}: NFC/NFD, letters, punctuation, word count and every mapped boundary`, () => {
      for (const source of [original, original.normalize("NFD")]) {
        const view = arabicProjection(source, "ar", "without");
        expect(wordRanges(view.text, "ar").length).toBe(
          wordRanges(source, "ar").length,
        );
        expect(TextAnalyzer.analyze(view.text, "ar").words).toBe(
          TextAnalyzer.analyze(source, "ar").words,
        );
        expect(
          [...view.text].filter((c) => /[\p{L}\p{N}\p{P}]/u.test(c)),
        ).toEqual([...source].filter((c) => /[\p{L}\p{N}\p{P}]/u.test(c)));
        let previous = 0;
        for (let i = 0; i <= source.length; i++) {
          const shown = view.toDisplay(i);
          expect(shown).toBeGreaterThanOrEqual(previous);
          expect(shown).toBeLessThanOrEqual(view.text.length);
          expect(view.toDisplay(view.toSource(shown))).toBe(shown);
          previous = shown;
        }
        expect(arabicProjection(source, "ar", "with").text).toBe(source);
      }
      expect(original).toBe(corpus.find(([key]) => key === name)[1]);
    });
});
