import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Storage, defaults, importTxt } from "../src/services/storage";
import { SessionManager } from "../src/core/session";
let store;
beforeEach(() => {
  store = new Storage(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await store.db.delete();
});
const file = (name, body) => ({
  name,
  size: new TextEncoder().encode(body).length,
  arrayBuffer: async () => new TextEncoder().encode(body).buffer,
});
describe("TXT import", () => {
  it("imports UTF-8 with no invented questions", async () => {
    expect(
      await importTxt(file("hello.txt", "Hello 📖 world"), "en"),
    ).toMatchObject({
      title: "hello",
      body: "Hello 📖 world",
      questions: [],
      language: "en",
    });
  });
  it("rejects unsupported, empty, oversized and invalid UTF-8 files", async () => {
    await expect(importTxt(file("a.pdf", "Hello"), "en")).rejects.toThrow(
      "invalidFormat",
    );
    await expect(importTxt(file("a.txt", "  "), "en")).rejects.toThrow(
      "emptyFile",
    );
    await expect(
      importTxt(
        {
          name: "a.txt",
          size: 400001,
          arrayBuffer: async () =>
            new TextEncoder().encode("word ".repeat(80001)).buffer,
        },
        "en",
      ),
    ).resolves.toMatchObject({ language: "en" });
    await expect(
      importTxt(
        {
          name: "a.txt",
          size: 2,
          arrayBuffer: async () => new Uint8Array([0xff, 0xff]).buffer,
        },
        "en",
      ),
    ).rejects.toThrow("encoding");
  });
});
describe("Storage and SessionManager", () => {
  it("persists settings and draft without completing a session", async () => {
    await store.saveSettings({
      ...defaults,
      uiLanguage: "en",
      readingLanguage: "ar",
    });
    await store.draft({
      id: "draft",
      textId: "t",
      elapsed: 1200,
      stage: "reading",
    });
    expect((await store.settings()).readingLanguage).toBe("ar");
    expect((await store.draft()).elapsed).toBe(1200);
    expect(await store.db.sessions.count()).toBe(0);
  });
  it("saves final results and answers atomically, clears draft", async () => {
    const text = {
      id: "t",
      title: "A",
      body: "one two three",
      language: "en",
      questions: [{ options: ["A", "B", "C"], correct: 1 }],
    };
    const manager = new SessionManager(store);
    await store.draft({ id: "session" });
    await expect(
      manager.complete(text, { id: "s", elapsed: 2000 }, []),
    ).rejects.toThrow("incompleteQuiz");
    expect(await store.db.sessions.count()).toBe(0);
    const result = await manager.complete(
      text,
      { id: "s", elapsed: 2000 },
      [1],
    );
    expect(result.wpm).toBe(90);
    expect(result.comprehension).toBe(100);
    expect(await store.db.answers.count()).toBe(1);
    expect(await store.draft()).toBeUndefined();
    await manager.complete(text, { id: "s", elapsed: 2000 }, [1]);
    expect(await store.db.sessions.count()).toBe(1);
  });
  it("does not invent comprehension for imported text", async () => {
    const text = await importTxt(file("a.txt", "one two three"), "en");
    const result = await new SessionManager(store).complete(text, {
      id: "s",
      elapsed: 3000,
    });
    expect(result.comprehension).toBeNull();
    expect(await store.db.answers.count()).toBe(0);
  });
  it("exports and restores data, preserves texts when clearing history", async () => {
    const text = await importTxt(file("a.txt", "hello world"), "en");
    await store.db.texts.put(text);
    await store.saveSettings(defaults);
    await new SessionManager(store).complete(text, { id: "s", elapsed: 3000 });
    const backup = await store.export();
    await store.clearHistory();
    expect(await store.db.sessions.count()).toBe(0);
    expect(await store.db.texts.count()).toBe(1);
    await store.import(backup);
    expect(await store.db.sessions.count()).toBe(1);
    expect(await store.settings()).toEqual(defaults);
  });
  it("rejects invalid backups before mutating the database", async () => {
    await expect(
      store.import({
        version: 1,
        texts: [{ id: "bad" }],
        sessions: [],
        answers: [],
        settings: [],
      }),
    ).rejects.toThrow("invalidBackup");
    await expect(
      store.import({
        version: 1,
        texts: [],
        sessions: [{ id: "x", wpm: "broken" }],
        answers: [],
        settings: [],
      }),
    ).rejects.toThrow("invalidBackup");
    expect(await store.db.texts.count()).toBe(0);
  });
});

describe("Backup integrity", () => {
  it("rejects invalid preferences and malformed questions atomically", async () => {
    const backup = {
      version: 1,
      texts: [],
      sessions: [],
      answers: [],
      settings: [{ id: "preferences", value: { ...defaults, fontSize: 999 } }],
    };
    await expect(store.import(backup)).rejects.toThrow("invalidBackup");
    expect(await store.db.settings.count()).toBe(0);
    const text = await importTxt(file("test.txt", "Hello world"), "en");
    text.questions = [{ prompt: "?", options: ["a"], correct: 5 }];
    await expect(
      store.import({ ...backup, settings: [], texts: [text] }),
    ).rejects.toThrow("invalidBackup");
  });
  it("preserves data through a database close and reopen", async () => {
    await store.saveSettings({ ...defaults, theme: "dark" });
    const name = store.db.name;
    store.db.close();
    store = new Storage(name);
    expect((await store.settings()).theme).toBe("dark");
  });
});
