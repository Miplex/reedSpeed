import "fake-indexeddb/auto";
import { describe, it, expect } from "vitest";
import { importDocument } from "../src/services/documents";
import { Storage, defaults } from "../src/services/storage";
import { zipSync, strToU8 } from "fflate";
const file = (name, source) => ({
  name,
  size: source.length,
  arrayBuffer: async () =>
    typeof source === "string"
      ? new TextEncoder().encode(source).buffer
      : source.buffer,
});
describe("Shared document import", () => {
  it("extracts Markdown as plain text for the common reader", async () => {
    const text = await importDocument(
      file(
        "Notes.md",
        "# A book\n\n**Calm** words and [a link](https://example.com).",
      ),
      "en",
    );
    expect(text.body).toBe("A book\n\nCalm words and a link.");
    expect(text.questions).toEqual([]);
    expect(text.sourceFormat).toBe("md");
    expect(text.imported).toBe(true);
  });
  it("rejects unsupported and empty files while removing the old file-size gate", async () => {
    await expect(
      importDocument(file("Image.png", "abc"), "en"),
    ).rejects.toThrow("invalidFormat");
    await expect(
      importDocument(
        { ...file("Book.md", "A valid book."), size: 20_000_001 },
        "en",
      ),
    ).resolves.toMatchObject({ body: "A valid book." });
    await expect(
      importDocument(file("Empty.md", " \n "), "en"),
    ).rejects.toThrow("noExtractableText");
  });
  it("rejects corrupted archives", async () => {
    await expect(
      importDocument(file("Broken.epub", new Uint8Array([1, 2, 3])), "en"),
    ).rejects.toThrow("documentError");
  });
  it("streams an XML entry larger than the former 5 MB boundary", async () => {
    const data = zipSync({
      "word/document.xml": strToU8(
        '<w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>' +
          "calm ".repeat(1_000_001) +
          "</w:t></w:r></w:p></w:body></w:document>",
      ),
    });
    const text = await importDocument(file("Huge.docx", data), "en");
    expect(text.body.length).toBeGreaterThan(5_000_000);
  });
  it("drops stale chapter/page offsets after edits while retaining original text", async () => {
    const s = new Storage(`edited-source-${crypto.randomUUID()}`);
    try {
      const original = {
        id: "source",
        title: "Book",
        body: "First page.\n\nSecond page.",
        language: "en",
        category: "personal",
        difficulty: "intermediate",
        questions: [],
        imported: true,
        sourceFormat: "pdf",
        sections: [
          { title: "1", page: 1, start: 0 },
          { title: "2", page: 2, start: 13 },
        ],
      };
      await s.saveText(original);
      const saved = await s.saveText({ ...original, body: "Short." });
      expect(saved.sections).toBeUndefined();
      expect(saved.originalBody).toBe(original.body);
      expect(saved.revision).toBe(2);
    } finally {
      await s.db.delete();
    }
  });
});
