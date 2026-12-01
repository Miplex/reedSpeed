import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, it, expect } from "vitest";
import { Storage, defaults } from "../src/services/storage";
import {
  localDay,
  periodStart,
  goalFor,
  goalProgress,
  goalHistory,
  validateGoal,
} from "../src/core/goals";
const goal = (patch = {}) => ({
  id: "g",
  period: "daily",
  metric: "words",
  target: 100,
  startsOn: "2026-11-29",
  createdAt: "2026-11-29T12:00:00Z",
  ...patch,
});
describe("Reading goals", () => {
  it("validates target and supports time/word goals", () => {
    expect(() => validateGoal(goal({ target: 0 }))).toThrow("invalidGoal");
    expect(() => validateGoal(goal({ target: 1.5 }))).toThrow();
    expect(validateGoal(goal({ metric: "minutes", target: 15 })).target).toBe(
      15,
    );
  });
  it("counts completed sessions within local day only", () => {
    const now = new Date(2026, 10, 30, 12);
    const sessions = [
      {
        date: new Date(2026, 10, 30, 10).toISOString(),
        words: 60,
        seconds: 120,
      },
      {
        date: new Date(2026, 10, 29, 10).toISOString(),
        words: 1000,
        seconds: 600,
      },
      { elapsed: 9000, date: now.toISOString() },
    ];
    expect(goalProgress(goal(), sessions, now)).toMatchObject({
      value: 60,
      percent: 60,
      completed: false,
    });
    expect(
      goalProgress(goal({ metric: "minutes", target: 2 }), sessions, now),
    ).toMatchObject({ value: 2, completed: true });
  });
  it("starts weeks on Monday and preserves previous target revisions", () => {
    const old = goal({ startsOn: "2026-11-29" }),
      next = goal({
        id: "new",
        target: 200,
        startsOn: "2026-11-30",
        createdAt: "2026-11-30T12:00:00Z",
      });
    expect(localDay(periodStart(new Date(2026, 10, 29), "weekly"))).toBe(
      "2026-11-23",
    );
    expect(
      goalFor([old, next], "daily", new Date(2026, 10, 29, 12)).target,
    ).toBe(100);
    expect(
      goalHistory([old, next], [], "daily", new Date(2026, 10, 30, 12)).map(
        (g) => g.target,
      ),
    ).toEqual([200, 100]);
  });
  it("saves edited goals and restores them with a backup", async () => {
    const db = new Storage(`goals-${crypto.randomUUID()}`);
    try {
      await db.saveGoal(goal());
      await db.saveGoal(
        goal({ id: "g2", target: 150, createdAt: "2026-11-29T13:00:00Z" }),
      );
      expect(
        goalFor(
          await db.db.readingGoals.toArray(),
          "daily",
          new Date(2026, 10, 29, 12),
        ).target,
      ).toBe(150);
      const backup = await db.export();
      expect(backup.version).toBe(3);
      await db.import(backup);
      expect(await db.db.readingGoals.count()).toBe(2);
    } finally {
      await db.db.delete();
    }
  });
  it("migrates a populated v1 database without losing records", async () => {
    const name = `migration-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(1).stores({
      texts: "id,language",
      sessions: "id,textId,language,date",
      answers: "id,sessionId",
      settings: "id",
    });
    await old.texts.put({
      id: "old",
      title: "Old",
      body: "Hello world",
      language: "en",
      questions: [],
    });
    await old.settings.put({ id: "preferences", value: defaults });
    await old.sessions.put({ id: "history", wpm: 120 });
    old.close();
    const current = new Storage(name);
    try {
      await current.db.open();
      expect(current.db.verno).toBe(3);
      expect(await current.db.texts.get("old")).toMatchObject({
        body: "Hello world",
        revision: 1,
      });
      expect((await current.db.sessions.get("history")).wpm).toBe(120);
      expect(await current.db.annotations.count()).toBe(0);
      expect(await current.settings()).toEqual(defaults);
    } finally {
      await current.db.delete();
    }
  });
});
