import { contentIndex } from "./contentStore";
import { findChunk } from "../core/content";
import { validateText } from "../core/texts";
import { readingProgress } from "../core/progress";
export async function prepareReadingDocument(storage, id, systemTexts = []) {
  const [stored, state, removed] = await Promise.all([
    storage.db.texts.get(id),
    storage.db.textStates.get(id),
    storage.db.settings.get("libraryRemoved"),
  ]);
  const text = stored || systemTexts.find((t) => t.id === id);
  if (!text || state?.deleted || removed?.value?.includes(id))
    throw Error("documentError");
  validateText(text);
  return { text, state };
}
export async function loadReadingWindow(storage, text, draft, cachedIndex) {
  const all = cachedIndex || (await contentIndex(storage, text.contentKey));
  if (
    !all.length ||
    all.length !== text.chunkCount ||
    all.some((c, i) => c.chunkIndex !== i || c.textId !== text.id)
  )
    throw Error("documentError");
  let total = 0;
  for (const row of all) {
    if (
      row.wordStart !== total ||
      !Number.isSafeInteger(row.wordCount) ||
      row.wordCount < 0
    )
      throw Error("documentError");
    total += row.wordCount;
  }
  if (total !== text.wordCount) throw Error("documentError");
  const anchor = draft.anchorOffset;
  const cursor = readingProgress(
    draft.wordPosition ?? ((draft.scroll || 0) * text.wordCount) / 100,
    text.wordCount,
  ).wordPosition;
  const current = Number.isSafeInteger(anchor)
    ? all.find((c, i) => anchor < (all[i + 1]?.start ?? text.codePointCount)) ||
      all.at(-1)
    : findChunk(all, cursor);
  const ci = current.chunkIndex,
    metas = all.slice(Math.max(0, ci - 1), Math.min(all.length, ci + 2));
  const rows = await storage.db.textChunks.bulkGet(metas.map((c) => c.id));
  if (
    rows.some(
      (r, i) =>
        !r ||
        r.textId !== text.id ||
        r.contentKey !== text.contentKey ||
        r.chunkIndex !== metas[i].chunkIndex,
    )
  )
    throw Error("documentError");
  const base = rows[0];
  return {
    index: all,
    body: rows.map((c) => c.content).join(""),
    draft: {
      ...draft,
      wordPosition: Math.max(
        0,
        (Number.isSafeInteger(anchor) ? current.wordStart : cursor) -
          base.wordStart,
      ),
      ...(Number.isSafeInteger(anchor)
        ? { anchorOffset: anchor - base.start }
        : {}),
    },
    info: {
      wordStart: base.wordStart,
      pointStart: base.start,
      totalWords: text.wordCount,
      lower: ci > 0 ? current.wordStart : null,
      upper: ci < all.length - 1 ? current.wordStart + current.wordCount : null,
      windowWords: rows.reduce((n, c) => n + c.wordCount, 0),
    },
  };
}
export function globalReadingDraft(value, info, textSnapshot) {
  const progress = readingProgress(
    value.wordPosition,
    info.totalWords,
    info.wordStart,
  );
  return {
    ...value,
    wordPosition: progress.wordPosition,
    scroll: progress.percent,
    textSnapshot,
    ...(value.anchorOffset !== undefined
      ? { anchorOffset: value.anchorOffset + info.pointStart }
      : {}),
  };
}
/** A later seek/restore wins; late IO cannot overwrite the active window. */
export class ReadingRequest {
  token = 0;
  begin() {
    return ++this.token;
  }
  current(token) {
    return token === this.token;
  }
  cancel() {
    this.token++;
  }
}
