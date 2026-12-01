import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import {
  validateQuestions,
  moveQuestion,
  removeOption,
} from "../src/core/questions";
import { Storage, importTxt } from "../src/services/storage";
import { SessionManager } from "../src/core/session";
const q = { prompt: "ما الجواب؟ 📖", options: ["أ", "ب"], correct: 1 };
describe("Question editing", () => {
  it("accepts empty questions and 2–5 options, rejects missing correct answer", () => {
    expect(validateQuestions([])).toEqual([]);
    expect(validateQuestions([q])).toEqual([q]);
    expect(
      validateQuestions([
        { ...q, options: ["a", "b", "c", "d", "e"], correct: 4 },
      ]),
    ).toHaveLength(1);
    expect(() => validateQuestions([{ ...q, correct: null }])).toThrow();
    expect(() => validateQuestions([{ ...q, options: ["a"] }])).toThrow();
    expect(() => validateQuestions([{ ...q, prompt: " " }])).toThrow();
  });
  it("reorders questions and repairs indexes after option removal", () => {
    expect(moveQuestion([q, { ...q, prompt: "second" }], 0, 1)[0].prompt).toBe(
      "second",
    );
    expect(
      removeOption({ ...q, options: ["a", "b", "c"], correct: 2 }, 0).correct,
    ).toBe(1);
    expect(
      removeOption({ ...q, options: ["a", "b", "c"] }, 1).correct,
    ).toBeNull();
  });
  it("saves Arabic questions with a text, scores the fifth option, and exports it", async () => {
    const store = new Storage(`questions-${crypto.randomUUID()}`);
    try {
      const text = {
        id: "t",
        imported: true,
        title: "Arabic",
        language: "ar",
        body: "هذا نص عربي",
        category: "personal",
        difficulty: "beginner",
        questions: [{ ...q, options: ["a", "b", "c", "d", "e"], correct: 4 }],
      };
      await store.saveText(text);
      const result = await new SessionManager(store).complete(
        text,
        { id: "s", elapsed: 3000 },
        [4],
      );
      expect(result.comprehension).toBe(100);
      const backup = await store.export();
      await store.import(backup);
      expect((await store.db.texts.get("t")).questions[0].options).toHaveLength(
        5,
      );
    } finally {
      await store.db.delete();
    }
  });
});

it("rejects visually identical NFC-equivalent answer options", () => {
  expect(() =>
    validateQuestions([
      { prompt: "Accent?", options: ["é", "e\u0301"], correct: 0 },
    ]),
  ).toThrow("invalidQuestions");
});
