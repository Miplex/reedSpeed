const pendingLocks = new Map();
import { TextAnalyzer } from "../core/reading";
import {
  importConfig,
  checkStorage,
  checkAllocation,
  resourceError,
  yieldToUI,
} from "./importConfig";
export class ChunkWriter {
  constructor(storage, metadata) {
    this.storage = storage;
    this.metadata = metadata;
    this.key = crypto.randomUUID();
    this.index = 0;
    this.words = 0;
    this.characters = 0;
    this.points = 0;
    this.excerpt = "";
    this.sections = [];
  }
  async begin() {
    const locks = globalThis.navigator?.locks;
    if (locks)
      await new Promise((resolve, reject) => {
        locks
          .request(
            "readspeed-import:" + this.key,
            () =>
              new Promise((release) => {
                pendingLocks.set(this.key, release);
                resolve();
              }),
          )
          .catch(reject);
      });
    try {
      await this.storage.db.importJobs.put({
        id: this.key,
        textId: this.metadata.id,
        createdAt: Date.now(),
      });
    } catch (e) {
      releaseImport(this.key);
      throw resourceError(e);
    }
    return this;
  }
  async append(content, metadata = {}, metrics) {
    if (!content) return;
    await checkStorage(content.length * 2 * importConfig.storageOverhead);
    metrics ||= TextAnalyzer.analyze(content, this.metadata.language);
    const row = {
      id: `${this.key}:${this.index}`,
      contentKey: this.key,
      textId: this.metadata.id,
      language: this.metadata.language,
      chapterIndex: metadata.chapterIndex || 0,
      chunkIndex: this.index,
      content,
      wordCount: metrics.words,
      characterCount: metrics.characters,
      wordStart: this.words,
      characterStart: this.characters,
      start: this.points,
      metadata,
    };
    try {
      await this.storage.db.transaction(
        "rw",
        [this.storage.db.textChunks, this.storage.db.importJobs],
        async () => {
          const job = await this.storage.db.importJobs.get(this.key);
          if (!job || job.textId !== this.metadata.id)
            throw Error("importCancelled");
          await this.storage.db.textChunks.put(row);
        },
      );
    } catch (e) {
      throw resourceError(e);
    }
    if (!this.excerpt) this.excerpt = content.slice(0, 160);
    this.index++;
    this.words += metrics.words;
    this.characters += metrics.characters;
    this.points += [...content].length;
  }
  async relabel(language, analyze) {
    let words = 0;
    for (let i = 0; i < this.index; i++) {
      const row = await this.storage.db.textChunks.get(`${this.key}:${i}`);
      if (!row) throw Error("importCancelled");
      const metrics = await analyze(row.content, language);
      await this.storage.db.transaction(
        "rw",
        [this.storage.db.textChunks, this.storage.db.importJobs],
        async () => {
          if (!(await this.storage.db.importJobs.get(this.key)))
            throw Error("importCancelled");
          await this.storage.db.textChunks.put({
            ...row,
            language,
            wordStart: words,
            wordCount: metrics.words,
          });
        },
      );
      words += metrics.words;
    }
    this.words = words;
    this.metadata.language = language;
  }
  finish(extra = {}) {
    if (!this.words) throw Error("noExtractableText");
    return {
      ...this.metadata,
      ...extra,
      body: "",
      chunked: true,
      contentKey: this.key,
      originalContentKey: this.key,
      chunkCount: this.index,
      wordCount: this.words,
      characterCount: this.characters,
      codePointCount: this.points,
      excerpt: this.excerpt,
    };
  }
  async abort() {
    await discardContent(this.storage, this.key);
  }
}
export function releaseImport(key) {
  pendingLocks.get(key)?.();
  pendingLocks.delete(key);
}
export async function cleanupImports(storage) {
  for (const job of await storage.db.importJobs.toArray()) {
    if (pendingLocks.has(job.id)) continue;
    const locks = globalThis.navigator?.locks;
    if (locks)
      await locks.request(
        "readspeed-import:" + job.id,
        { ifAvailable: true },
        async (lock) => {
          if (lock) await discardContent(storage, job.id);
        },
      );
    else if (Date.now() - job.createdAt > 86400000)
      await discardContent(storage, job.id);
  }
}
export async function discardContent(storage, key) {
  if (!key) return;
  await storage.db.transaction(
    "rw",
    [storage.db.textChunks, storage.db.importJobs],
    async () => {
      if (await storage.db.importJobs.get(key)) {
        await storage.db.textChunks.where("contentKey").equals(key).delete();
        await storage.db.importJobs.delete(key);
      }
    },
  );
  releaseImport(key);
}
export async function contentChunks(storage, key) {
  return storage.db.textChunks
    .where("[contentKey+chunkIndex]")
    .between([key, 0], [key, Infinity])
    .toArray();
}
export async function contentIndex(storage, key) {
  const result = [];
  await storage.db.textChunks
    .where("[contentKey+chunkIndex]")
    .between([key, 0], [key, Infinity])
    .each((row) => {
      const { content, ...meta } = row;
      result.push(meta);
    });
  return result;
}
export async function materializeText(storage, text, original = false) {
  const key = original ? text.originalContentKey : text.contentKey;
  if (!key || (!original && !text.chunked)) return text;
  const index = await contentIndex(storage, key);
  checkAllocation(index.reduce((n, c) => n + c.characterCount * 6, 0));
  const chunks = await contentChunks(storage, key);
  if (!chunks.length) throw Error("documentError");
  await yieldToUI();
  const body = chunks.map((c) => c.content).join("");
  return {
    ...text,
    body,
    ...(original ? { originalBody: body } : {}),
  };
}
export async function stageBody(storage, text) {
  const writer = await new ChunkWriter(storage, text).begin();
  try {
    let start = 0;
    while (start < text.body.length) {
      let end = Math.min(
        text.body.length,
        start + importConfig.chunkCharacters,
      );
      while (end < text.body.length && !/\s/u.test(text.body[end])) end++;
      if (end < text.body.length) end++;
      await writer.append(text.body.slice(start, end));
      start = end;
      await yieldToUI();
    }
    return writer.finish({ sections: text.sections });
  } catch (e) {
    await writer.abort();
    throw e;
  }
}
