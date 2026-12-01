import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import {
  createAnnotation,
  resolveAnnotation,
  textParagraphs,
  validateAnnotation,
} from "../src/core/annotations";
import { Storage } from "../src/services/storage";
const text = { id: "ar", body: "أهلاً 📖 بالعالم\n\nنص عربي جديد" };
describe("Unicode notes and bookmarks", () => {
  it("uses code-point offsets without splitting emoji or Arabic", () => {
    const chars = [...text.body],
      start = chars.indexOf("📖");
    const a = createAnnotation(text, {
      type: "fragment",
      start,
      end: start + 1,
      note: "Test",
    });
    expect(a.quote).toBe("📖");
    expect(resolveAnnotation(a, text.body)).toMatchObject({
      status: "valid",
      start,
      end: start + 1,
    });
    expect(textParagraphs(text.body)[1].start).toBe(
      [...text.body.split("\n\n")[0]].length + 2,
    );
  });
  it("relocates a unique quote after insertions and preserves removed fragments", () => {
    const a = createAnnotation(text, { type: "bookmark", start: 0, end: 5 });
    expect(resolveAnnotation(a, "مقدمة\n" + text.body).status).toBe(
      "relocated",
    );
    expect(resolveAnnotation(a, "Different text").status).toBe("orphaned");
    expect(a.quote).toBe([...text.body].slice(0, 5).join(""));
  });
  it("does not guess ambiguous repeated fragments", () => {
    const a = createAnnotation(
      { id: "t", body: "same" },
      { type: "fragment", start: 0, end: 4 },
    );
    expect(resolveAnnotation(a, "same same").status).toBe("orphaned");
  });
  it("keeps text notes without an artificial anchor, validates empty notes", () => {
    const a = createAnnotation(text, { note: "My note" });
    expect(resolveAnnotation(a, "changed").status).toBe("unplaced");
    expect(() => createAnnotation(text, { note: "" })).toThrow(
      "invalidAnnotation",
    );
    expect(() => validateAnnotation({ ...a, end: 1 })).toThrow();
  });
  it("persists, edits and removes annotations without changing the source", async () => {
    const store = new Storage(`notes-${crypto.randomUUID()}`);
    try {
      const a = createAnnotation(text, { type: "bookmark", start: 0, end: 4 });
      await store.saveAnnotation(a);
      await store.saveAnnotation({ ...a, note: "Edited" });
      store.db.close();
      await store.db.open();
      expect((await store.db.annotations.get(a.id)).note).toBe("Edited");
      expect(text.body).toContain("📖");
      await store.deleteAnnotation(a.id);
      expect(await store.db.annotations.count()).toBe(0);
    } finally {
      await store.db.delete();
    }
  });
});
