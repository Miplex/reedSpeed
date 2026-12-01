import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import {
  filterSessions,
  previousSession,
  sessionIdFromHash,
  snapshotText,
} from "../src/core/history";
import { Storage } from "../src/services/storage";
import { SessionManager } from "../src/core/session";
import catalog from "../src/data/texts/catalog";
const now = Date.parse("2026-11-30T12:00:00Z");
const sessions = [
  {
    id: "a",
    language: "ru",
    textId: "one",
    date: "2026-11-30T10:00:00Z",
    wpm: 100,
    algorithmVersion: "v1",
  },
  {
    id: "b",
    language: "en",
    textId: "two",
    date: "2026-11-29T10:00:00Z",
    wpm: 120,
    algorithmVersion: "v1",
  },
  {
    id: "c",
    language: "ru",
    textId: "three",
    date: "2026-11-01T10:00:00Z",
    wpm: 90,
    algorithmVersion: "v1",
  },
];
describe("Session history", () => {
  it("filters by period, language and text together", () => {
    expect(
      filterSessions(sessions, { period: "7", language: "ru" }, now).map(
        (s) => s.id,
      ),
    ).toEqual(["a"]);
    expect(
      filterSessions(sessions, { period: "all", textId: "three" }, now).map(
        (s) => s.id,
      ),
    ).toEqual(["c"]);
  });
  it("only compares older same-language compatible sessions", () => {
    expect(previousSession(sessions, sessions[0]).id).toBe("c");
    expect(previousSession(sessions, sessions[2])).toBeUndefined();
    expect(
      previousSession(sessions, { ...sessions[0], algorithmVersion: "v2" }),
    ).toBeUndefined();
  });
  it("parses reloadable detail URLs without throwing on malformed IDs", () => {
    expect(sessionIdFromHash("#session/a%20b")).toBe("a b");
    expect(sessionIdFromHash("#session/%ZZ")).toBeNull();
  });
  it("preserves the original questions and text after user edits", async () => {
    const store = new Storage(`snapshot-${crypto.randomUUID()}`);
    try {
      const text = {
        ...structuredClone(catalog[0]),
        id: "user",
        imported: true,
      };
      const draft = {
        id: "session",
        elapsed: 30000,
        textSnapshot: snapshotText(text),
      };
      const result = await new SessionManager(store).complete(
        draft.textSnapshot,
        draft,
        [0, 1, 1],
      );
      await store.saveText({ ...text, body: "Другой текст.", questions: [] });
      expect(result.textSnapshot.body).toBe(catalog[0].body);
      expect(result.textSnapshot.questions).toHaveLength(3);
      expect(await store.db.answers.count()).toBe(3);
      store.db.close();
      await store.db.open();
      expect(
        (await store.db.sessions.get("session")).textSnapshot.questions[0]
          .prompt,
      ).toBe(catalog[0].questions[0].prompt);
    } finally {
      await store.db.delete();
    }
  });
});

it("rolls back the whole completion when answer persistence fails", async () => {
  const store = new Storage(`rollback-${crypto.randomUUID()}`);
  try {
    const text = catalog[0],
      draft = {
        id: "unfinished",
        textId: text.id,
        elapsed: 6000,
        stage: "quiz",
      };
    await store.draft(draft);
    store.db.answers.hook("creating", () => {
      throw Error("write failed");
    });
    await expect(
      new SessionManager(store).complete(text, draft, [0, 1, 1]),
    ).rejects.toThrow("write failed");
    expect(await store.db.sessions.count()).toBe(0);
    expect((await store.draft()).id).toBe("unfinished");
    expect(await store.db.textStates.count()).toBe(0);
  } finally {
    await store.db.delete();
  }
});
