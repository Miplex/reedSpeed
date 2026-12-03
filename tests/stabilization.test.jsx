import { documentLanguage } from "../src/core/language";
import "fake-indexeddb/auto";
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { readingProgress } from "../src/core/progress";
import { arabicProjection, arabicText, isHarakat } from "../src/core/arabic";
import { wordRanges, validReadingPreferences } from "../src/core/prompter";
import { textParagraphs } from "../src/core/annotations";
import {
  makeBlocks,
  blockTarget,
  advanceBlocks,
  movingWindowStyle,
} from "../src/core/blocks";
import { resetQuiz, leaveQuiz, quizStarted } from "../src/core/quiz";
import { ReadingEngine, TextAnalyzer } from "../src/core/reading";
import { Storage, defaults, validateBackup } from "../src/services/storage";
import { ChunkWriter } from "../src/services/contentStore";
import {
  loadReadingWindow,
  globalReadingDraft,
  prepareReadingDocument,
  ReadingRequest,
} from "../src/services/readerDocument";
import { importDocument } from "../src/services/documents";
import { SessionManager } from "../src/core/session";
import { zipSync, strToU8 } from "fflate";
import Reading from "../src/modules/reading/Reading";
import BlockDisplay from "../src/modules/reading/BlockDisplay";
import Comprehension from "../src/modules/comprehension/Comprehension";
import { translate } from "../src/services/localization";
const store = () => new Storage("stabilization-" + crypto.randomUUID());
const body = "أَكَلَ الطِّفْلُ تُفَّاحَةً، ثُمَّ قَرَأَ كِتَابًا.\n\nهٰذَا نَصٌّ عَرَبِيٌّ. أَحْمَدُ يَقْرَأُ.";
const text = (id = "one") => ({
  id,
  title: id,
  body,
  language: "ar",
  category: "personal",
  difficulty: "intermediate",
  questions: [],
  imported: true,
});
const props = { ...defaults, readingMode: "block", arabicHarakat: "without" };
const t = (k) => translate("en", k);
describe("Canonical progress and Arabic projection", () => {
  it("clamps motion progress and never derives it from a viewport guide", () => {
    for (const position of [-20, 0, 3.5, 10, 100, NaN]) {
      const p = readingProgress(position, 10);
      expect(p.read).toBeGreaterThanOrEqual(0);
      expect(p.percent).toBeLessThanOrEqual(100);
      expect(p.remaining).toBeGreaterThanOrEqual(0);
    }
    expect(readingProgress(3, 10, 2)).toEqual({
      wordPosition: 5,
      read: 5,
      remaining: 5,
      percent: 50,
    });
  });
  it("keeps letters, hamza, punctuation, whitespace, Quranic symbols and non-Arabic marks", () => {
    const input = "أُ إِ آ ﷲ أ إ آ اٟ بِسْمِ ۝ ۞ ۩ وۥ يۦ — e\u0301 ١٢٣،!";
    const result = arabicText(input, "ar", "without");
    expect(result).toBe("أ إ آ ﷲ أ إ آ اٟ بسم ۝ ۞ ۩ وۥ يۦ — e\u0301 ١٢٣،!");
    for (const cp of [
      0x064b, 0x064c, 0x064d, 0x064e, 0x064f, 0x0650, 0x0651, 0x0652, 0x0670,
      0x06d6, 0x06df, 0x06e7, 0x06ed, 0x08f0,
    ])
      expect(isHarakat(String.fromCodePoint(cp))).toBe(true);
    expect(arabicText(input, "en", "without")).toBe(input);
  });
  it("maps each original word range to valid displayed boundaries without changing word count", () => {
    const p = arabicProjection(body, "ar", "without");
    const words = wordRanges(body, "ar");
    for (const w of words) {
      const shown = p.text.slice(p.toDisplay(w.start), p.toDisplay(w.end));
      expect(shown).toBe(
        arabicText(body.slice(w.start, w.end), "ar", "without"),
      );
      expect(p.toSource(p.toDisplay(w.end))).toBeGreaterThanOrEqual(w.end);
    }
    expect(TextAnalyzer.analyze(body, "ar").words).toBe(
      TextAnalyzer.analyze(p.text, "ar").words,
    );
    expect(arabicText(body, "ar", "with")).toBe(body);
    for (const form of ["NFC", "NFD"])
      expect(
        arabicText("أَحْمَدُ".normalize(form), "ar", "without").normalize("NFC"),
      ).toBe("أحمد");
  });
  for (const mode of ["standard", "auto", "guided", "rsvp", "block"])
    it(`${mode} displays Arabic projection without mutating the source`, () => {
      const original = structuredClone(text());
      const html = renderToString(
        <Reading
          text={original}
          draft={{ id: "draft", wordPosition: 3 }}
          settings={{ ...props, readingMode: mode }}
          updateSettings={() => {}}
          t={t}
        />,
      );
      expect(html).toContain('dir="rtl"');
      expect(html).toContain('data-start="0"');
      expect(html).toContain("أكل الطفل تفاحة");
      expect(original).toEqual(text());
    });
  for (const blockVariant of ["A", "B", "C", "D", "E"])
    it(`${blockVariant} uses the same absolute word indices in both Arabic views`, () => {
      const w = wordRanges(body, "ar"),
        p = { ...props, blockVariant };
      const b = makeBlocks(
        w,
        textParagraphs(body),
        w.map((word, i) => ({ ...word, y: Math.floor(i / 3) * 38 })),
        p,
        400,
        38,
      );
      expect(b[0].start).toBe(0);
      expect(b.at(-1).end).toBe(w.length);
      const html = renderToString(
        <BlockDisplay
          body={body}
          words={w}
          blocks={b}
          index={0}
          prefs={p}
          t={t}
          language="ar"
        />,
      );
      expect(html).toContain('dir="rtl"');
      expect(html).not.toContain("الطِّفْلُ");
      let cursor = 0;
      for (const block of b) {
        expect(block.start).toBe(cursor);
        cursor = blockTarget(b, cursor, 1);
      }
      expect(cursor).toBe(w.length);
    });
  it("aligns E group boundaries globally across loaded windows", () => {
    const w = wordRanges("one two three four five six seven"),
      p = { ...props, blockVariant: "E", blockGroupSize: 3 };
    const b = makeBlocks(
      w,
      textParagraphs("one two three four five six seven"),
      [],
      p,
      400,
      38,
      100,
    );
    expect(b.map((x) => x.end)).toEqual([2, 5, 7]);
  });
  it("D lines control only the clipping window, not the progress cursor", () => {
    const clip = movingWindowStyle({
      ...props,
      blockVariant: "D",
      blockWindowLines: 4,
      fontSize: 20,
      lineHeight: 2,
    });
    expect(clip.clipPath).toContain("80px");
    expect(readingProgress(12, 100).percent).toBe(12);
    expect(validReadingPreferences({ ...props, arabicHarakat: "bad" })).toBe(
      false,
    );
  });
});
describe("Quiz attempt state", () => {
  it("returns without changing reading time/index or completing a session", async () => {
    const s = store();
    try {
      const draft = {
        id: "attempt",
        textId: "one",
        stage: "quiz",
        elapsed: 10000,
        wordPosition: 17,
        scroll: 30,
        selected: [1],
        questionIndex: 1,
      };
      await s.draft(leaveQuiz(draft));
      expect(await s.draft()).toMatchObject({
        stage: "reading",
        wordPosition: 17,
        elapsed: 10000,
        selected: [1],
      });
      expect(await s.db.sessions.count()).toBe(0);
      expect(quizStarted(draft.selected)).toBe(true);
      const clean = resetQuiz(draft);
      expect(clean).toMatchObject({
        selected: [],
        questionIndex: 0,
        elapsed: 10000,
        wordPosition: 17,
      });
      expect(quizStarted(clean.selected)).toBe(false);
    } finally {
      await s.db.delete();
    }
  });
  for (const language of ["ru", "en", "tr"])
    it(`provides exit, restart and return even without questions in ${language}`, () => {
      const tt = (k) => translate(language, k);
      const html = renderToString(
        <Comprehension
          text={text()}
          draft={{ id: "draft" }}
          t={tt}
          onSave={() => {}}
          onComplete={() => {}}
        />,
      );
      for (const key of ["returnToReading", "restartQuiz", "closeQuiz"])
        expect(html).toContain(tt(key));
    });
  it("projects Arabic quiz prompts/options while retaining original answers", () => {
    const source = {
      ...text(),
      questions: [
        { prompt: "مَنْ قَرَأَ؟", options: ["الطِّفْلُ", "أَحْمَدُ"], correct: 0 },
      ],
    };
    const draft = {
      id: "quiz",
      selected: [0],
      readingPreferences: { arabicHarakat: "without" },
    };
    const html = renderToString(
      <Comprehension
        text={source}
        draft={draft}
        t={t}
        onSave={() => {}}
        onComplete={() => {}}
      />,
    );
    expect(html).toContain("الطفل");
    expect(html).not.toContain("الطِّفْلُ");
    expect(source.questions[0].options[0]).toBe("الطِّفْلُ");
    expect(draft.selected).toEqual([0]);
  });
});
async function seed(s) {
  await s.saveSettings({ ...defaults, theme: "dark", uiLanguage: "tr" });
  for (const id of ["one", "two"]) {
    await s.saveText(text(id));
    await s.patchTextState(id, { progress: 20, readingPreferences: props });
    await s.db.sessions.put({ id: "session-" + id, textId: id });
    await s.db.answers.put({ id: "answer-" + id, sessionId: "session-" + id });
    await s.db.annotations.put({ id: "note-" + id, textId: id });
  }
  await s.draft({
    id: "draft",
    textId: "one",
    elapsed: 10000,
    stage: "reading",
  });
  const writer = await new ChunkWriter(s, { ...text("one"), body: "" }).begin();
  await writer.append("temporary words");
  return writer;
}
describe("Transactional library lifecycle", () => {
  it("clear failure rolls back books, draft and preferences", async () => {
    const s = store();
    try {
      await seed(s);
      const fail = (key) => {
        if (key === "libraryRemoved") throw Error("clear failed");
      };
      s.db.settings.hook("creating", fail);
      await expect(s.clearLibrary(["system"])).rejects.toThrow("clear failed");
      s.db.settings.hook("creating").unsubscribe(fail);
      expect(await s.db.texts.count()).toBe(2);
      expect(await s.draft()).toMatchObject({ textId: "one" });
      expect((await s.settings()).theme).toBe("dark");
    } finally {
      await s.db.delete();
    }
  });
  it("late reader writes cannot resurrect a deleted book's draft or progress", async () => {
    const s = store();
    try {
      await seed(s);
      await s.deleteText("one");
      await expect(
        s.saveReadingDraft({
          id: "old",
          textId: "one",
          scroll: 80,
          elapsed: 1000,
        }),
      ).rejects.toThrow();
      expect(await s.draft()).toBeUndefined();
      expect(await s.db.textStates.get("one")).toBeUndefined();
      await expect(
        new SessionManager(s).complete(text("one"), {
          id: "late-result",
          elapsed: 1000,
        }),
      ).rejects.toThrow();
      expect(await s.db.sessions.get("late-result")).toBeUndefined();
    } finally {
      await s.db.delete();
    }
  });

  it("deletes only a book, all its versions/chunks/jobs/answers/annotations and draft", async () => {
    const s = store();
    try {
      await seed(s);
      await s.deleteText("one");
      for (const table of ["texts", "textStates"])
        expect(await s.db[table].get("one")).toBeUndefined();
      expect(await s.db.texts.get("two")).toBeDefined();
      expect(await s.db.answers.get("answer-two")).toBeDefined();
      expect(await s.db.answers.get("answer-one")).toBeUndefined();
      expect(await s.db.textChunks.count()).toBe(0);
      expect(await s.db.importJobs.count()).toBe(0);
      expect(await s.db.annotations.get("note-one")).toBeUndefined();
      expect(await s.draft()).toBeUndefined();
      expect((await s.settings()).theme).toBe("dark");
    } finally {
      await s.db.delete();
    }
  });
  it("rolls back related deletions if any operation fails", async () => {
    const s = store();
    try {
      await seed(s);
      const hook = () => {
        throw Error("failure");
      };
      s.db.texts.hook("deleting", hook);
      await expect(s.deleteText("one")).rejects.toThrow("failure");
      s.db.texts.hook("deleting").unsubscribe(hook);
      expect(await s.db.answers.get("answer-one")).toBeDefined();
      expect(await s.db.annotations.get("note-one")).toBeDefined();
      expect(await s.db.textChunks.count()).toBe(1);
      expect(await s.db.texts.get("two")).toBeDefined();
    } finally {
      await s.db.delete();
    }
  });
  it("clears library data and draft while preserving app preferences and goals", async () => {
    const s = store();
    try {
      const writer = await seed(s);
      await s.db.readingGoals.put({ id: "goal", period: "daily" });
      await s.clearLibrary(["system-book"]);
      for (const table of [
        "texts",
        "textChunks",
        "importJobs",
        "sessions",
        "answers",
        "annotations",
      ])
        expect(await s.db[table].count()).toBe(0);
      expect((await s.settings()).uiLanguage).toBe("tr");
      expect(await s.db.readingGoals.count()).toBe(1);
      expect((await s.db.settings.get("libraryRemoved")).value).toContain(
        "system-book",
      );
      await expect(writer.append("late import data")).rejects.toThrow();
      expect(await s.db.textChunks.count()).toBe(0);
    } finally {
      await s.db.delete();
    }
  });
  it("persists removal of system examples and does not delete unrelated preferences", async () => {
    const s = store();
    try {
      await s.saveSettings(defaults);
      await s.deleteText("system", { system: true });
      await expect(
        prepareReadingDocument(s, "system", [text("system")]),
      ).rejects.toThrow();
      s.db.close();
      await s.db.open();
      expect((await s.db.settings.get("libraryRemoved")).value).toContain(
        "system",
      );
    } finally {
      await s.db.delete();
    }
  });
});
describe("Imported document initialization and races", () => {
  const content =
    "First heading\n\nFirst paragraph keeps every word.\n\nSecond paragraph ends here.";
  const docx = zipSync({
    "word/document.xml": strToU8(
      '<w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>First paragraph keeps every word.</w:t></w:r></w:p><w:p><w:r><w:t>Second paragraph ends here.</w:t></w:r></w:p></w:body></w:document>',
    ),
  });
  const epub = zipSync({
    "META-INF/container.xml": strToU8(
      '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
    ),
    "book.opf": strToU8(
      '<package><manifest><item id="one" href="one.xhtml"/><item id="two" href="two.xhtml"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>',
    ),
    "one.xhtml": strToU8(
      "<h1>First heading</h1><p>First paragraph keeps every word.</p>",
    ),
    "two.xhtml": strToU8("<p>Second paragraph ends here.</p>"),
  });
  for (const [name, source] of [
    ["test.txt", content],
    [
      "test.md",
      "# First heading\n\nFirst paragraph keeps every word.\n\nSecond paragraph ends here.",
    ],
    [
      "test.html",
      "<h1>First heading</h1><p>First paragraph keeps every word.</p><p>Second paragraph ends here.</p>",
    ],
    ["test.docx", docx],
    ["test.epub", epub],
  ])
    it(`${name} initializes each mode and A–E from the same saved model`, async () => {
      const s = store();
      try {
        const imported = await importDocument(new File([source], name), "en", {
          storage: s,
        });
        await s.saveText(imported);
        const { text: doc } = await prepareReadingDocument(s, imported.id);
        const loaded = await loadReadingWindow(s, doc, {
          id: "draft",
          wordPosition: 0,
          elapsed: 0,
        });
        const w = wordRanges(loaded.body, "en");
        expect(w.length).toBe(loaded.info.windowWords);
        const whole = (await s.fullText(doc)).body;
        expect(TextAnalyzer.analyze(whole, "en").words).toBe(doc.wordCount);
        const last = await loadReadingWindow(s, doc, {
          wordPosition: doc.wordCount,
        });
        expect(whole.indexOf("First paragraph")).toBeLessThan(
          whole.indexOf("Second paragraph"),
        );
        for (const mode of ["standard", "auto", "guided", "rsvp", "block"])
          for (const variant of ["A", "B", "C", "D", "E"]) {
            const prefs = {
              ...defaults,
              readingMode: mode,
              blockVariant: variant,
            };
            const b = makeBlocks(
              w,
              textParagraphs(loaded.body),
              w.map((word, i) => ({ ...word, y: Math.floor(i / 4) * 38 })),
              prefs,
            );
            expect(b.at(-1).end).toBe(w.length);
            expect(
              globalReadingDraft(
                { ...last.draft, wordPosition: last.info.windowWords },
                last.info,
                doc,
              ).scroll,
            ).toBe(100);
          }
      } finally {
        await s.db.delete();
      }
    });
  it("rejects missing/cross-document chunks and missing documents", async () => {
    const s = store();
    try {
      await expect(prepareReadingDocument(s, "missing")).rejects.toThrow();
      const doc = await importDocument(new File([content], "one.txt"), "en", {
        storage: s,
      });
      await s.saveText(doc);
      const rows = await s.db.textChunks.toArray();
      await s.db.textChunks.update(rows[0].id, { textId: "wrong" });
      await expect(
        loadReadingWindow(s, doc, { wordPosition: 0 }),
      ).rejects.toThrow();
    } finally {
      await s.db.delete();
    }
  });
  it("lets the newest async seek win and invalidates work after unmount", async () => {
    const request = new ReadingRequest();
    let resolveOld;
    const old = request.begin();
    const pending = new Promise((r) => (resolveOld = r)).then((value) =>
      request.current(old) ? value : null,
    );
    const newer = request.begin();
    expect(request.current(newer)).toBe(true);
    resolveOld("old document");
    expect(await pending).toBe(null);
    request.cancel();
    expect(request.current(newer)).toBe(false);
  });
  it("does not copy progress/preferences from another document", async () => {
    const s = store();
    try {
      await s.saveText(text("one"));
      await s.saveText(text("two"));
      await s.patchTextState("one", {
        progress: 90,
        readingResume: { wordPosition: 50 },
        readingPreferences: { readingMode: "block", blockVariant: "E" },
      });
      expect((await prepareReadingDocument(s, "two")).state).toBeUndefined();
      expect((await prepareReadingDocument(s, "two")).text.id).toBe("two");
    } finally {
      await s.db.delete();
    }
  });
});

describe("Language and durable state boundaries", () => {
  it("allows an explicit source-language correction before publishing without changing content", async () => {
    const s = store();
    try {
      const doc = await importDocument(new File([body], "Language.txt"), "ru", {
        storage: s,
      });
      const corrected = await s.relabelImport(doc, "tr");
      expect(corrected.language).toBe("tr");
      expect(
        (await s.db.textChunks.toArray()).every((c) => c.language === "tr"),
      ).toBe(true);
      await s.saveText(corrected);
      expect((await s.fullText(corrected)).body).toBe(body);
      await expect(s.relabelImport(corrected, "ar")).rejects.toThrow();
    } finally {
      await s.db.delete();
    }
  });
  it("restores legacy scroll-only drafts through the same global word index", async () => {
    const s = store();
    try {
      const doc = await importDocument(
        new File(
          [
            "First source words.\n\nSecond source paragraph has more words.\n\nFinal paragraph.",
          ],
          "Legacy.txt",
        ),
        "en",
        { storage: s },
      );
      await s.saveText(doc);
      const loaded = await loadReadingWindow(s, doc, {
        id: "legacy",
        scroll: 55,
        elapsed: 1000,
      });
      expect(
        globalReadingDraft(loaded.draft, loaded.info, doc).wordPosition,
      ).toBeCloseTo(doc.wordCount * 0.55);
    } finally {
      await s.db.delete();
    }
  });
  it("rejects inconsistent global word starts before starting the reader", async () => {
    const s = store();
    try {
      const doc = await importDocument(
        new File([body], "Bad-index.txt"),
        "ar",
        { storage: s },
      );
      await s.saveText(doc);
      const row = await s.db.textChunks.toCollection().first();
      await s.db.textChunks.update(row.id, { wordStart: 999 });
      await expect(
        loadReadingWindow(s, doc, { wordPosition: 0 }),
      ).rejects.toThrow("documentError");
    } finally {
      await s.db.delete();
    }
  });

  it("uses strong source scripts instead of the library filter and keeps mixed text explicit", () => {
    expect(documentLanguage("هذا نص عربي يحتوي على كلمات كثيرة.", "ru")).toBe(
      "ar",
    );
    expect(
      documentLanguage("Это русский текст с несколькими словами.", "en"),
    ).toBe("ru");
    expect(
      documentLanguage("An English document with several simple words.", "ru"),
    ).toBe("en");
    expect(documentLanguage("Türkçe okumak için güzel bir gün.", "en")).toBe(
      "tr",
    );
    expect(documentLanguage("İstanbul is a city.", "en")).toBe("en");
    expect(documentLanguage("Short words", "tr")).toBe("tr");
    expect(documentLanguage("Книга ve İstanbul مرحبًا بالعالم", "ru")).toBe(
      "ru",
    );
  });
  it("detects Arabic at import, recomputes chunk metadata and leaves the vocalized original intact", async () => {
    const s = store();
    try {
      const doc = await importDocument(new File([body], "Arabic.txt"), "ru", {
        storage: s,
      });
      expect(doc.language).toBe("ar");
      await s.saveText(doc);
      const rows = await s.db.textChunks.toArray();
      expect(rows.every((r) => r.language === "ar")).toBe(true);
      expect(rows.map((r) => r.content).join("")).toBe(body);
      expect(doc.wordCount).toBe(TextAnalyzer.analyze(body, "ar").words);
      expect((await s.fullText(doc)).body).toContain("الطِّفْلُ");
    } finally {
      await s.db.delete();
    }
  });
  it("detects English independently from Russian UI defaults", async () => {
    const s = store();
    try {
      const doc = await importDocument(
        new File(
          ["A new English text has the correct source language."],
          "English.txt",
        ),
        "ru",
        { storage: s },
      );
      expect(doc.language).toBe("en");
      expect(
        (await s.db.textChunks.toArray()).every((r) => r.language === "en"),
      ).toBe(true);
    } finally {
      await s.db.delete();
    }
  });
  it("atomically saves the draft and per-book state or retains the prior snapshot", async () => {
    const s = store();
    try {
      await seed(s);
      await s.saveText(text("new"));
      const fail = () => {
        throw Error("state failure");
      };
      s.db.textStates.hook("creating", fail);
      await expect(
        s.saveReadingDraft({
          id: "new",
          textId: "new",
          elapsed: 2000,
          wordPosition: 4,
          scroll: 40,
        }),
      ).rejects.toThrow();
      s.db.textStates.hook("creating").unsubscribe(fail);
      expect(await s.draft()).toMatchObject({ id: "draft", textId: "one" });
      expect(await s.db.textStates.get("new")).toBeUndefined();
    } finally {
      await s.db.delete();
    }
  });
  it("normal backup restore recovers deleted visibility metadata as well as source text", async () => {
    const s = store();
    try {
      await s.saveSettings(defaults);
      await s.saveText(text());
      const backup = await s.export();
      expect(() => validateBackup(backup)).not.toThrow();
      await s.clearLibrary(["system"]);
      expect((await s.db.settings.get("libraryRemoved")).value).toContain(
        "system",
      );
      await s.import(backup);
      expect((await prepareReadingDocument(s, "one")).text.body).toBe(body);
      expect((await s.db.settings.get("libraryRemoved")).value).toEqual([]);
      await s.clearLibrary(["system"]);
      const legacy = {
        ...backup,
        settings: backup.settings.filter((s) => s.id !== "libraryRemoved"),
      };
      await s.import(legacy);
      expect((await prepareReadingDocument(s, "one")).text.body).toBe(body);
      expect((await s.db.settings.get("libraryRemoved")).value).toEqual([]);
    } finally {
      await s.db.delete();
    }
  });
});
