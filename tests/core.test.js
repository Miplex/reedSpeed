import { describe, it, expect } from "vitest";
import {
  TextAnalyzer,
  Timer,
  ReadingEngine,
  MetricsCalculator,
} from "../src/core/reading";
import { translate, dictionaries } from "../src/services/localization";
import texts from "../src/data/texts/index.json";
describe("TextAnalyzer", () => {
  it("handles empty text and standalone punctuation", () => {
    expect(TextAnalyzer.analyze("").words).toBe(0);
    expect(TextAnalyzer.analyze("hello   world — !").words).toBe(2);
  });
  it("counts Arabic words with punctuation", () => {
    expect(TextAnalyzer.analyze("مرحبًا بالعالم، هذا كتاب.", "ar").words).toBe(
      4,
    );
  });
  it("normalizes Unicode and counts code points", () => {
    expect(TextAnalyzer.analyze("e\u0301 📖").characters).toBe(3);
    expect(TextAnalyzer.analyze("Merhaba dünya!", "tr").words).toBe(2);
  });
  it("has Unicode fallback for all four languages", () => {
    for (const text of texts) {
      expect(
        TextAnalyzer.analyze(text.body, text.language, true).words,
      ).toBeGreaterThan(50);
      expect(
        TextAnalyzer.analyze(text.body, text.language).words,
      ).toBeGreaterThan(50);
    }
    expect(TextAnalyzer.analyze("مرحبا — ! بالعالم", "ar", true).words).toBe(2);
  });
});
describe("Timer and ReadingEngine", () => {
  it("counts only active monotonic time, idempotently pauses and resumes", () => {
    let time = 0;
    const timer = new Timer(0, () => time);
    timer.start();
    time = 1500;
    timer.start();
    expect(timer.seconds()).toBe(1.5);
    timer.pause();
    time = 9000;
    timer.pause();
    expect(timer.seconds()).toBe(1.5);
    timer.start();
    time = 10000;
    expect(timer.seconds()).toBe(2.5);
  });
  it("restores unfinished sessions paused without counting time away", () => {
    let time = 20000;
    const engine = new ReadingEngine(
      { id: "x", elapsed: 4000, scroll: 20 },
      () => time,
    );
    expect(engine.timer.seconds()).toBe(4);
    time = 80000;
    expect(engine.timer.seconds()).toBe(4);
    engine.resume();
    time += 1000;
    engine.pause();
    expect(engine.snapshot().elapsed).toBe(5000);
    expect(engine.snapshot().scroll).toBe(20);
  });
});
describe("MetricsCalculator", () => {
  it("guards zero time and absent comprehension", () => {
    expect(
      MetricsCalculator.calculate({ words: 100, characters: 500, seconds: 0 }),
    ).toMatchObject({ wpm: 0, cpm: 0, comprehension: null });
  });
  it("calculates rates and records version", () => {
    expect(
      MetricsCalculator.calculate({
        words: 120,
        characters: 600,
        seconds: 30,
        correctAnswers: 2,
        totalQuestions: 3,
      }),
    ).toMatchObject({
      wpm: 240,
      cpm: 1200,
      comprehension: 67,
      algorithmVersion: "unicode-segmenter-v1",
    });
  });
});
describe("Localization and content", () => {
  it("has matching keys and independent content language", () => {
    expect(Object.keys(dictionaries.ru).sort()).toEqual(
      Object.keys(dictionaries.en).sort(),
    );
    expect(Object.keys(dictionaries.tr).sort()).toEqual(
      Object.keys(dictionaries.en).sort(),
    );
    expect(translate("tr", "library")).toBe("Kütüphane");
    expect(translate("unknown", "library")).toBe("Library");
    expect(texts.find((t) => t.language === "ar").body).toContain("مريم");
  });
  it("has 3 valid questions per original text", () => {
    for (const text of texts) {
      expect(text.questions).toHaveLength(3);
      for (const q of text.questions) {
        expect(q.options.length).toBeGreaterThanOrEqual(3);
        expect(q.options[q.correct]).toBeTruthy();
      }
    }
  });
});
