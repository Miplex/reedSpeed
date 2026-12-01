import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import { Storage } from "../src/services/storage";
import { validateCatalog } from "../src/core/texts";
import catalog from "../src/data/texts/catalog";
describe("Library state and catalog", () => {
  it("keeps stable unique validated IDs for every built-in collection", () => {
    expect(catalog).toHaveLength(4);
    expect(() => validateCatalog([catalog[0], catalog[0]])).toThrow(
      "duplicateText",
    );
  });
  it("persists favorites and reading progress independently of text contents", async () => {
    const store = new Storage(`library-${crypto.randomUUID()}`);
    try {
      await store.patchTextState(catalog[0].id, { favorite: true });
      await store.patchTextState(catalog[0].id, { progress: 48 });
      store.db.close();
      await store.db.open();
      expect(await store.db.textStates.get(catalog[0].id)).toMatchObject({
        favorite: true,
        progress: 48,
      });
      await store.patchTextState(catalog[0].id, { favorite: false });
      expect((await store.db.textStates.get(catalog[0].id)).favorite).toBe(
        false,
      );
    } finally {
      await store.db.delete();
    }
  });
  it("edits user metadata and tracks body revision without altering original text", async () => {
    const store = new Storage(`edit-${crypto.randomUUID()}`);
    try {
      const custom = { ...catalog[0], id: "custom", imported: true };
      await store.saveText(custom);
      await store.saveText({
        ...custom,
        title: "New",
        difficulty: "advanced",
        category: "science",
      });
      expect((await store.db.texts.get("custom")).revision).toBe(1);
      await store.saveText({
        ...custom,
        body: custom.body + "\nНовое предложение.",
      });
      expect((await store.db.texts.get("custom")).revision).toBe(2);
      expect((await store.db.texts.get("custom")).originalBody).toBe(
        catalog[0].body,
      );
      expect(catalog[0].id).toBe("ru-garden");
    } finally {
      await store.db.delete();
    }
  });
});
