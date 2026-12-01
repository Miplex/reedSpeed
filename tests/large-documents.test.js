import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, it, expect, vi, afterEach } from "vitest";
import { Storage, validateBackup, defaults } from "../src/services/storage";
import { importDocument } from "../src/services/documents";
import {
  contentIndex,
  contentChunks,
  ChunkWriter,
  discardContent,
} from "../src/services/contentStore";
import {
  checkAllocation,
  checkStorage,
  storageCapacity,
} from "../src/services/importConfig";
import { TextAnalyzer } from "../src/core/reading";
import { SessionManager } from "../src/core/session";
import { findChunk, textMetrics } from "../src/core/content";
import { footerBounds, footerHeight, validFooter } from "../src/core/footer";
import { zipSync, strToU8 } from "fflate";
const textFile = (name, body) => new File([body], name, { type: "text/plain" });
const store = () => new Storage("large-" + crypto.randomUUID());
afterEach(() => vi.unstubAllGlobals());
describe("Resource-based import and chunk publication", () => {
  it("streams a large Unicode TXT, restores exact order and completes a session using whole-document metrics", async () => {
    const s = store(),
      body = "Книга 📖 ve İstanbul. مرحبًا بالعالم!\n\n".repeat(12000);
    try {
      const progress = [];
      const text = await importDocument(textFile("Large.txt", body), "ru", {
        storage: s,
        onProgress: (p) => progress.push(p.words),
      });
      expect(body.length).toBeGreaterThan(400000);
      expect(text.chunkCount).toBeGreaterThan(5);
      expect(text.body).toBe("");
      expect(await s.db.texts.count()).toBe(0);
      expect(await s.db.importJobs.count()).toBe(1);
      await s.saveText(text);
      expect(await s.db.importJobs.count()).toBe(0);
      const rows = await contentChunks(s, text.contentKey);
      expect(rows.map((c) => c.content).join("")).toBe(body);
      expect(textMetrics(text)).toEqual(TextAnalyzer.analyze(body, "ru"));
      expect((await s.fullText(text)).body).toBe(body);
      expect(progress.at(-1)).toBe(text.wordCount);
      expect(progress.every((p, i) => !i || p >= progress[i - 1])).toBe(true);
      const result = await new SessionManager(s).complete(
        text,
        { id: "done", elapsed: 60000 },
        [],
      );
      expect(result.words).toBe(text.wordCount);
      expect(result.textSnapshot.contentKey).toBe(text.contentKey);
      expect(result.wpm).toBe(text.wordCount);
    } finally {
      await s.db.delete();
    }
  });
  it("round-trips v3 chunks, immutable snapshots and preferences after database reopen", async () => {
    const a = store(),
      b = store();
    try {
      const t = await importDocument(
        textFile("Book.txt", "A calm page.\n\n".repeat(12000)),
        "en",
        { storage: a },
      );
      await a.saveText(t);
      await a.saveSettings({
        ...defaults,
        footerMode: "hidden",
        footerHeight: 310,
        footerOpacity: 0.7,
        footerAutoHide: true,
      });
      await new SessionManager(a).complete(t, { id: "s", elapsed: 60000 }, []);
      const data = await a.export();
      expect(data.version).toBe(3);
      expect(() => validateBackup(data)).not.toThrow();
      await b.import(data);
      b.db.close();
      await b.db.open();
      expect((await b.fullText(await b.db.texts.get(t.id))).body).toBe(
        "A calm page.\n\n".repeat(12000),
      );
      expect((await b.settings()).footerMode).toBe("hidden");
      expect((await b.db.sessions.get("s")).words).toBe(t.wordCount);
      const broken = structuredClone(data);
      broken.textChunks.splice(0, 1);
      expect(() => validateBackup(broken)).toThrow("invalidBackup");
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
  it("cancels after extraction begins, removes pending blocks, and can retry without losing old documents", async () => {
    const s = store(),
      controller = new AbortController();
    try {
      await s.saveText({
        id: "old",
        title: "Old",
        body: "Keep this text.",
        language: "en",
        category: "personal",
        difficulty: "beginner",
        questions: [],
        imported: true,
      });
      await expect(
        importDocument(textFile("Cancel.txt", "word ".repeat(100000)), "en", {
          storage: s,
          signal: controller.signal,
          onProgress: (p) => {
            if (p.words) controller.abort();
          },
        }),
      ).rejects.toMatchObject({ name: "AbortError" });
      expect(await s.db.textChunks.count()).toBe(0);
      expect(await s.db.importJobs.count()).toBe(0);
      expect((await s.db.texts.get("old")).body).toBe("Keep this text.");
      const retry = await importDocument(
        textFile("Retry.txt", "Words after cancellation."),
        "en",
        { storage: s },
      );
      await s.saveText(retry);
      expect(await s.db.texts.count()).toBe(2);
    } finally {
      await s.db.delete();
    }
  });
  it("handles both quota estimates and actual quota write errors with cleanup", async () => {
    const s = store();
    try {
      vi.stubGlobal("navigator", {
        storage: { estimate: async () => ({ quota: 100, usage: 99 }) },
      });
      await expect(
        importDocument(textFile("No room.txt", "word ".repeat(30000)), "en", {
          storage: s,
        }),
      ).rejects.toThrow("storageCapacity");
      expect(await s.db.importJobs.count()).toBe(0);
      vi.stubGlobal("navigator", {});
      const put = vi
        .spyOn(s.db.textChunks, "put")
        .mockRejectedValue(new DOMException("Full", "QuotaExceededError"));
      await expect(
        importDocument(textFile("Full.txt", "A valid document."), "en", {
          storage: s,
        }),
      ).rejects.toThrow("storageCapacity");
      put.mockRestore();
      expect(await s.db.importJobs.count()).toBe(0);
      expect(await s.db.textChunks.count()).toBe(0);
    } finally {
      await s.db.delete();
    }
  });
  it("does not publish a PDF/HTML scan with no extractable words or leave partial data", async () => {
    const s = store();
    try {
      await expect(
        importDocument(
          textFile(
            "Scan.html",
            '<html><img src="not-loaded"><script>ignored()</script></html>',
          ),
          "en",
          { storage: s },
        ),
      ).rejects.toThrow("noExtractableText");
      expect(await s.db.texts.count()).toBe(0);
      expect(await s.db.importJobs.count()).toBe(0);
    } finally {
      await s.db.delete();
    }
  });
  it("imports EPUB chapters in spine order without an entry-count or chapter-text cap", async () => {
    const s = store();
    try {
      const files = {
        "META-INF/container.xml": strToU8(
          '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
        ),
        "book.opf": strToU8(
          '<package><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
        ),
        "a.xhtml": strToU8("<h1>First in archive</h1><p>آخر فصل</p>"),
        "b.xhtml": strToU8(
          "<h1>First in spine</h1><p>" +
            "A long chapter. ".repeat(9000) +
            "</p>",
        ),
      };
      for (let i = 0; i < 2100; i++)
        files["ignored" + i + ".png"] = new Uint8Array([0]);
      const t = await importDocument(
        new File([zipSync(files)], "Chapters.epub"),
        "en",
        { storage: s },
      );
      expect(t.sections.map((c) => c.title)).toEqual([
        "First in spine",
        "First in archive",
      ]);
      expect(t.characterCount).toBeGreaterThan(100000);
      await s.saveText(t);
      expect((await s.fullText(t)).body.indexOf("First in spine")).toBe(0);
    } finally {
      await s.db.delete();
    }
  });
  it("excludes unfinished imports from backup and discards them safely", async () => {
    const s = store();
    try {
      const pending = await importDocument(
        textFile("Pending.txt", "Do not publish."),
        "en",
        { storage: s },
      );
      expect((await s.export()).textChunks).toEqual([]);
      await s.discardImport(pending);
      expect(await s.db.textChunks.count()).toBe(0);
    } finally {
      await s.db.delete();
    }
  });
  it("preserves v2 documents, answers, preferences and recovery draft during v3 migration", async () => {
    const name = "v2-" + crypto.randomUUID(),
      old = new Dexie(name);
    old.version(2).stores({
      texts: "id,language",
      sessions: "id,textId,language,date",
      answers: "id,sessionId",
      settings: "id",
      readingGoals: "id,period,startsOn",
      textStates: "id,favorite,lastReadAt",
      annotations: "id,textId,type,createdAt",
    });
    await old.texts.put({ id: "old", body: "Original body." });
    await old.settings.put({
      id: "draft",
      value: {
        id: "draft",
        textId: "old",
        elapsed: 5000,
        wordPosition: 120000,
        stage: "reading",
      },
    });
    await old.answers.put({ id: "answer", answer: 1 });
    old.close();
    const s = new Storage(name);
    try {
      await s.db.open();
      expect(s.db.verno).toBe(3);
      expect((await s.db.texts.get("old")).body).toBe("Original body.");
      expect((await s.draft()).wordPosition).toBe(120000);
      expect(await s.db.answers.count()).toBe(1);
      expect(await s.db.textChunks.count()).toBe(0);
    } finally {
      await s.db.delete();
    }
  });
});
describe("Footer and resource policies", () => {
  it("bounds resizing relative to the actual viewport, without changing playback settings", () => {
    for (const h of [360, 800, 1200])
      for (const mode of ["expanded", "compact"]) {
        const b = footerBounds(h, mode);
        expect(footerHeight(99999, h, mode)).toBe(b.max);
        expect(footerHeight(-1, h, mode)).toBe(b.min);
        expect(b.max).toBeLessThanOrEqual(h * 0.55);
      }
  });
  it("validates all persisted footer modes, opacity and auto-hide", () => {
    for (const footerMode of ["expanded", "compact", "hidden"])
      expect(
        validFooter({
          footerMode,
          footerHeight: 300,
          footerOpacity: 0.7,
          footerAutoHide: true,
        }),
      ).toBe(true);
    expect(validFooter({ footerMode: "fake" })).toBe(false);
    expect(validFooter({ footerOpacity: 0 })).toBe(false);
  });
  it("uses reported resource capacity and tolerates unavailable estimates", async () => {
    expect(
      await storageCapacity({
        estimate: async () => ({ quota: 1000, usage: 250 }),
      }),
    ).toBe(750);
    expect(await storageCapacity({})).toBe(null);
    expect(() => checkAllocation(101, 100)).toThrow("memoryCapacity");
    expect(() => checkAllocation(101, null)).not.toThrow();
    await expect(
      checkStorage(100, { estimate: async () => ({ quota: 100, usage: 1 }) }),
    ).rejects.toThrow("storageCapacity");
  });
  it("resolves word positions across block boundaries rather than resetting totals", () => {
    const chunks = [
      { wordStart: 0, wordCount: 100 },
      { wordStart: 100, wordCount: 200 },
      { wordStart: 300, wordCount: 50 },
    ];
    expect(findChunk(chunks, 100)).toBe(chunks[1]);
    expect(findChunk(chunks, 349)).toBe(chunks[2]);
    expect(findChunk(chunks, 99)).toBe(chunks[0]);
  });
});

it("retains immutable chunk revisions and original source when a large document is edited", async () => {
  const s = store();
  try {
    const body = "An original page.\n\n".repeat(7000);
    const old = await importDocument(textFile("Original.txt", body), "en", {
      storage: s,
    });
    await s.saveText(old);
    const session = await new SessionManager(s).complete(
      old,
      { id: "original-session", elapsed: 60000 },
      [],
    );
    const edited = await s.saveText({
      ...old,
      chunked: false,
      body: "A new introduction.\n\n" + body,
    });
    expect(edited.contentKey).not.toBe(old.contentKey);
    expect(edited.originalContentKey).toBe(old.contentKey);
    expect(edited.revision).toBe(2);
    expect((await s.fullText(session.textSnapshot)).body).toBe(body);
    expect((await s.fullText(edited, true)).body).toBe(body);
    const data = await s.export();
    expect(() => validateBackup(data)).not.toThrow();
  } finally {
    await s.db.delete();
  }
});
it("removes newly staged edit blocks when publishing metadata fails", async () => {
  const s = store();
  try {
    await s.saveText({
      id: "old",
      title: "Old",
      body: "Original words.",
      language: "en",
      category: "personal",
      difficulty: "beginner",
      questions: [],
      imported: true,
    });
    const put = vi
      .spyOn(s.db.texts, "put")
      .mockRejectedValue(new DOMException("Full", "QuotaExceededError"));
    await expect(
      s.saveText({
        id: "old",
        title: "Edited",
        body: "changed words ".repeat(8000),
        language: "en",
        category: "personal",
        difficulty: "beginner",
        questions: [],
        imported: true,
      }),
    ).rejects.toThrow("storageCapacity");
    put.mockRestore();
    expect((await s.db.texts.get("old")).body).toBe("Original words.");
    expect(await s.db.importJobs.count()).toBe(0);
    expect(await s.db.textChunks.count()).toBe(0);
  } finally {
    await s.db.delete();
  }
});
it("rejects duplicated chunk IDs and forged metrics before backup restoration", async () => {
  const s = store();
  try {
    const t = await importDocument(
      textFile("Validate.txt", "A valid text. ".repeat(8000)),
      "en",
      { storage: s },
    );
    await s.saveText(t);
    const data = await s.export();
    const duplicate = structuredClone(data);
    duplicate.textChunks[1].id = duplicate.textChunks[0].id;
    expect(() => validateBackup(duplicate)).toThrow("invalidBackup");
    const corrupt = structuredClone(data);
    corrupt.textChunks[0].wordCount++;
    expect(() => validateBackup(corrupt)).toThrow("invalidBackup");
  } finally {
    await s.db.delete();
  }
});
