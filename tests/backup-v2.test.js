import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, it, expect } from "vitest";
import { Storage, defaults, validateBackup } from "../src/services/storage";
import { createAnnotation } from "../src/core/annotations";
import { SessionManager } from "../src/core/session";
import { snapshotText } from "../src/core/history";
import catalog from "../src/data/texts/catalog";
const empty = () => ({
  version: 2,
  texts: [],
  sessions: [],
  answers: [],
  settings: [],
  readingGoals: [],
  textStates: [],
  annotations: [],
});
describe("Backup v2 and compatibility", () => {
  it("round-trips every new entity, Unicode snapshots and an unfinished draft", async () => {
    const a = new Storage(`roundtrip-a-${crypto.randomUUID()}`),
      b = new Storage(`roundtrip-b-${crypto.randomUUID()}`);
    try {
      const text = {
        ...structuredClone(catalog[3]),
        id: "custom-ar",
        imported: true,
      };
      await a.saveText(text);
      await a.saveGoal({
        id: "daily",
        period: "daily",
        metric: "words",
        target: 200,
        startsOn: "2026-11-30",
        createdAt: "2026-11-30T12:00:00Z",
      });
      await a.patchTextState(text.id, {
        favorite: true,
        progress: 35,
        lastReadAt: "2026-11-30T12:00:00Z",
      });
      const annotation = createAnnotation(text, {
        type: "fragment",
        start: 0,
        end: 12,
        note: "عربي 📖",
      });
      await a.saveAnnotation(annotation);
      await new SessionManager(a).complete(
        text,
        { id: "done", elapsed: 60000 },
        [1, 0, 1],
      );
      await a.draft({
        id: "unfinished",
        textId: text.id,
        stage: "reading",
        elapsed: 1500,
        scroll: 35,
        anchorOffset: 4,
        textSnapshot: snapshotText(text),
      });
      const backup = JSON.parse(JSON.stringify(await a.export()));
      validateBackup(backup);
      await b.import(backup);
      b.db.close();
      await b.db.open();
      expect((await b.db.annotations.get(annotation.id)).note).toBe("عربي 📖");
      expect((await b.db.textStates.get(text.id)).favorite).toBe(true);
      expect(await b.db.readingGoals.count()).toBe(1);
      expect(await b.db.sessions.count()).toBe(1);
      expect(await b.db.answers.count()).toBe(3);
      expect((await b.draft()).elapsed).toBe(1500);
      expect((await b.db.texts.get(text.id)).originalBody).toBe(text.body);
      expect((await b.db.sessions.get("done")).textSnapshot.body).toBe(
        text.body,
      );
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
  it("accepts v1 backups without erasing existing v2 entities", async () => {
    const store = new Storage(`legacy-${crypto.randomUUID()}`);
    try {
      await store.patchTextState("ru-garden", { favorite: true });
      await store.import({
        version: 1,
        texts: [],
        sessions: [],
        answers: [],
        settings: [{ id: "preferences", value: defaults }],
      });
      expect((await store.db.textStates.get("ru-garden")).favorite).toBe(true);
    } finally {
      await store.db.delete();
    }
  });
  it("rejects malformed states, annotations and duplicate IDs before a write", async () => {
    const store = new Storage(`invalid-${crypto.randomUUID()}`);
    try {
      const data = empty();
      data.texts = [{ ...catalog[0], imported: true }];
      data.annotations = [{ id: "bad", textId: "ru-garden", type: "fragment" }];
      await expect(store.import(data)).rejects.toThrow("invalidBackup");
      expect(await store.db.texts.count()).toBe(0);
      expect(() =>
        validateBackup({
          ...empty(),
          textStates: [{ id: "t", favorite: true, progress: 101 }],
        }),
      ).toThrow("invalidBackup");
      expect(() =>
        validateBackup({
          ...empty(),
          settings: [{ id: "draft" }, { id: "draft" }],
        }),
      ).toThrow("invalidBackup");
    } finally {
      await store.db.delete();
    }
  });
  it("rejects invalid draft anchors and mismatched snapshots", () => {
    const draft = {
      id: "d",
      textId: catalog[0].id,
      stage: "reading",
      elapsed: 2000,
      textSnapshot: snapshotText(catalog[0]),
      anchorOffset: 100000,
    };
    expect(() =>
      validateBackup({ ...empty(), settings: [{ id: "draft", value: draft }] }),
    ).toThrow("invalidBackup");
  });
  it("serializes rapid favorite toggles without losing a change", async () => {
    const store = new Storage(`toggle-${crypto.randomUUID()}`);
    try {
      await Promise.all([
        store.patchTextState("t", (s) => ({ favorite: !s.favorite })),
        store.patchTextState("t", (s) => ({ favorite: !s.favorite })),
      ]);
      expect((await store.db.textStates.get("t")).favorite).toBe(false);
    } finally {
      await store.db.delete();
    }
  });
  it("retains v1 answers, draft, original text and settings through schema migration", async () => {
    const name = `full-migration-${crypto.randomUUID()}`,
      old = new Dexie(name);
    old.version(1).stores({
      texts: "id,language",
      sessions: "id,textId,language,date",
      answers: "id,sessionId",
      settings: "id",
    });
    await old.texts.put({ ...catalog[0], imported: true });
    await old.answers.put({
      id: "a",
      sessionId: "historical",
      question: 0,
      answer: 0,
    });
    await old.settings.bulkPut([
      { id: "preferences", value: defaults },
      {
        id: "draft",
        value: {
          id: "d",
          textId: catalog[0].id,
          elapsed: 1200,
          stage: "reading",
          scroll: 20,
        },
      },
    ]);
    old.close();
    const store = new Storage(name);
    try {
      await store.db.open();
      expect((await store.db.texts.get(catalog[0].id)).originalBody).toBe(
        catalog[0].body,
      );
      expect((await store.db.answers.get("a")).answer).toBe(0);
      expect((await store.draft()).elapsed).toBe(1200);
      expect(await store.settings()).toEqual(defaults);
    } finally {
      await store.db.delete();
    }
  });
});

describe("History metadata reconciliation", () => {
  it("makes legacy sessions discoverable without changing favorite or progress", async () => {
    const store = new Storage(`reconcile-${crypto.randomUUID()}`);
    try {
      await store.db.sessions.put({
        id: "old",
        textId: "text",
        date: "2026-11-30T12:00:00Z",
        seconds: 60,
      });
      await store.reconcileTextStates();
      expect(await store.db.textStates.get("text")).toMatchObject({
        progress: 100,
        lastReadAt: "2026-11-30T12:00:00Z",
      });
      await store.patchTextState("text", { favorite: true, progress: 40 });
      await store.reconcileTextStates();
      expect(await store.db.textStates.get("text")).toMatchObject({
        favorite: true,
        progress: 40,
      });
    } finally {
      await store.db.delete();
    }
  });
});
