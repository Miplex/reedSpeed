import {
  importConfig,
  checkStorage,
  checkAllocation,
  resourceError,
  yieldToUI,
} from "./importConfig";
import {
  contentChunks,
  contentIndex,
  materializeText,
  stageBody,
  discardContent,
  releaseImport,
  cleanupImports,
  ChunkWriter,
} from "./contentStore";
import {
  readingDefaults,
  backgrounds,
  validReadingPreferences,
  validDocumentPreferences,
} from "../core/prompter";
import { reconcileHistoryMetadata } from "./libraryState";
import { validateAnnotation } from "../core/annotations";
import Dexie from "dexie";
import { validateText, validateTextState } from "../core/texts";
import { validateGoal } from "../core/goals";
import { TextAnalyzer } from "../core/reading";

export const defaults = {
  ...readingDefaults,
  mobileReaderAccent: null,
  mobileReaderGlowIntensity: 70,
  mobileReaderGlow: true,
  mobileReaderPanel: "compact",
  mobileReaderFloatPosition: null,
  uiLanguage: "ru",
  readingLanguage: "ru",
  theme: "system",
  fontSize: 20,
  lineHeight: 1.9,
  background: "paper",
};
export class Storage {
  constructor(name = "readspeed") {
    this.db = new Dexie(name);
    this.db.version(1).stores({
      texts: "id,language",
      sessions: "id,textId,language,date",
      answers: "id,sessionId",
      settings: "id",
    });
    this.db
      .version(2)
      .stores({
        readingGoals: "id,period,startsOn",
        textStates: "id,favorite,lastReadAt",
        annotations: "id,textId,type,createdAt",
      })
      .upgrade(async (tx) => {
        await tx
          .table("texts")
          .toCollection()
          .modify((text) => {
            if (text.revision === undefined) text.revision = 1;
            if (text.originalBody === undefined) text.originalBody = text.body;
          });
        await reconcileHistoryMetadata(tx);
      });
    this.db.version(3).stores({
      textChunks:
        "id,textId,contentKey,[contentKey+chunkIndex],[textId+chapterIndex]",
      importJobs: "id,createdAt",
    });
  }
  async fullText(text, original = false) {
    return materializeText(this, text, original);
  }
  async discardImport(text) {
    return discardContent(this, text?.contentKey);
  }
  async cleanupImports() {
    await cleanupImports(this);
  }
  async reconcileTextStates() {
    await this.db.transaction(
      "rw",
      [this.db.sessions, this.db.textStates],
      (tx) => reconcileHistoryMetadata(tx),
    );
  }
  async saveText(text) {
    if (!text.imported) throw Error("invalidText");
    let stagedKey = null;
    if (
      text.body &&
      ((!text.chunked && text.body.length > importConfig.chunkCharacters) ||
        text.chunked)
    ) {
      text = await stageBody(this, { ...text, chunked: false });
      stagedKey = text.contentKey;
    }
    const { editQuestions, ...clean } = text;
    try {
      const result = await this.db.transaction(
        "rw",
        [this.db.texts, this.db.textChunks, this.db.importJobs],
        async () => {
          const previous = await this.db.texts.get(text.id);
          if (previous && previous.body !== text.body && !text.chunked)
            delete clean.sections;
          validateText(clean);
          if (text.chunked) {
            const chunks = await contentIndex(this, text.contentKey);
            if (
              chunks.length !== text.chunkCount ||
              chunks.some(
                (c, i) => c.chunkIndex !== i || c.textId !== text.id,
              ) ||
              chunks.reduce((n, c) => n + c.wordCount, 0) !== text.wordCount
            )
              throw Error("invalidText");
          }
          const saved = {
            ...clean,
            ...(text.chunked
              ? {
                  originalContentKey:
                    previous?.originalContentKey ||
                    text.originalContentKey ||
                    text.contentKey,
                }
              : {}),
            originalBody:
              previous?.originalBody ??
              clean.originalBody ??
              previous?.body ??
              clean.body,
            revision: previous
              ? (previous.revision || 1) +
                (previous.body !== text.body ||
                previous.contentKey !== text.contentKey
                  ? 1
                  : 0)
              : 1,
          };
          if (previous && previous.body !== text.body && !text.chunked)
            delete saved.sections;
          if (
            previous &&
            !previous.chunked &&
            previous.originalBody !== undefined &&
            !previous.originalContentKey
          )
            delete saved.originalContentKey;
          if (saved.originalContentKey)
            saved.originalBody = previous?.originalBody || "";
          await this.db.texts.put(saved);
          if (text.chunked) {
            await this.db.importJobs.delete(text.contentKey);
          }
          return saved;
        },
      );
      if (text.chunked) releaseImport(text.contentKey);
      return result;
    } catch (e) {
      if (stagedKey) await discardContent(this, stagedKey);
      throw resourceError(e);
    }
  }
  async saveAnnotation(annotation) {
    validateAnnotation(annotation);
    await this.db.annotations.put(annotation);
  }
  async deleteAnnotation(id) {
    await this.db.annotations.delete(id);
  }
  async patchTextState(id, patch) {
    return this.db.transaction("rw", this.db.textStates, async () => {
      const before = await this.db.textStates.get(id);
      const base = { id, favorite: false, progress: 0, ...before };
      const next = {
        ...base,
        ...(typeof patch === "function" ? patch(base) : patch),
      };
      validateTextState(next);
      await this.db.textStates.put(next);
      return next;
    });
  }
  async saveGoal(goal) {
    validateGoal(goal);
    await this.db.readingGoals.put(goal);
  }
  async settings() {
    return {
      ...defaults,
      ...(await this.db.settings.get("preferences"))?.value,
    };
  }
  async saveSettings(value) {
    await this.db.settings.put({ id: "preferences", value });
  }
  async draft(value) {
    if (value === undefined)
      return (await this.db.settings.get("draft"))?.value;
    if (value === null) return this.db.settings.delete("draft");
    return this.db.settings.put({ id: "draft", value });
  }
  async export() {
    return this.db.transaction("r", this.db.tables, async () => {
      let estimated = 0;
      await this.db.textChunks.toCollection().each((c) => {
        estimated += c.content.length * 6;
      });
      checkAllocation(estimated);
      const pending = new Set(
        (await this.db.importJobs.toArray()).map((j) => j.id),
      );
      return {
        version: 3,
        texts: await this.db.texts.toArray(),
        sessions: await this.db.sessions.toArray(),
        answers: await this.db.answers.toArray(),
        settings: [
          ...(await this.db.settings.toArray()),
          ...((await this.db.settings.get("libraryRemoved"))
            ? []
            : [{ id: "libraryRemoved", value: [] }]),
        ],
        readingGoals: await this.db.readingGoals.toArray(),
        textStates: await this.db.textStates.toArray(),
        annotations: await this.db.annotations.toArray(),
        textChunks: await this.db.textChunks
          .filter((c) => !pending.has(c.contentKey))
          .toArray(),
      };
    });
  }
  async import(data) {
    validateBackup(data);
    await checkStorage(
      (data.textChunks || []).reduce((n, c) => n + c.content.length * 2.4, 0) +
        data.texts.reduce((n, t) => n + t.body.length * 2.4, 0),
    );
    await this.db.transaction("rw", this.db.tables, async () => {
      for (const key of [
        "texts",
        "sessions",
        "answers",
        "settings",
        "readingGoals",
        "textStates",
        "annotations",
        "textChunks",
      ])
        await this.db[key].bulkPut(data[key] || []);
      if (!data.settings.some((s) => s.id === "libraryRemoved"))
        await this.db.settings.put({ id: "libraryRemoved", value: [] });
      await reconcileHistoryMetadata(Dexie.currentTransaction);
    });
  }
  async relabelImport(text, language) {
    if (!["ru", "en", "tr", "ar"].includes(language))
      throw Error("invalidText");
    if (!text.chunked) return { ...text, language };
    const job = await this.db.importJobs.get(text.contentKey);
    if (!job || job.textId !== text.id) throw Error("documentError");
    const writer = new ChunkWriter(this, { ...text, language });
    Object.assign(writer, { key: text.contentKey, index: text.chunkCount });
    await writer.relabel(language, async (content, locale) => {
      await yieldToUI();
      return TextAnalyzer.analyze(content, locale);
    });
    return { ...text, language, wordCount: writer.words };
  }
  async saveReadingDraft(value, { system = false } = {}) {
    return this.db.transaction(
      "rw",
      [this.db.settings, this.db.textStates, this.db.texts],
      async () => {
        if (!value) {
          await this.db.settings.delete("draft");
          return null;
        }
        const removed =
          (await this.db.settings.get("libraryRemoved"))?.value || [];
        if (
          removed.includes(value.textId) ||
          (!system && !(await this.db.texts.get(value.textId)))
        )
          throw Error("documentError");
        await this.db.settings.put({ id: "draft", value });
        const previous = await this.db.textStates.get(value.textId);
        const state = {
          id: value.textId,
          favorite: false,
          ...previous,
          progress: Math.max(0, Math.min(100, value.scroll || 0)),
          lastOpenedAt: new Date().toISOString(),
          ...(value.readingPreferences
            ? {
                readingPreferences: value.readingPreferences,
                readingResume: {
                  sourceIdentity:
                    value.sourceIdentity || value.textSnapshot?.contentKey,
                  wordPosition: value.wordPosition || 0,
                  elapsed: value.elapsed || 0,
                  scroll: value.scroll || 0,
                  blockWait: value.blockWait || 0,
                  blockTailBeat: 0,
                  blockPosition: value.blockPosition,
                  readingPreferences: value.readingPreferences,
                },
              }
            : {}),
        };
        await this.db.textStates.put(state);
        return state;
      },
    );
  }
  async deleteText(id) {
    const jobs = [];
    await this.db.transaction("rw", this.db.tables, async () => {
      const sessions = await this.db.sessions
        .where("textId")
        .equals(id)
        .primaryKeys();
      if (sessions.length)
        await this.db.answers.where("sessionId").anyOf(sessions).delete();
      await this.db.sessions.where("textId").equals(id).delete();
      await this.db.textChunks.where("textId").equals(id).delete();
      await this.db.annotations.where("textId").equals(id).delete();
      jobs.push(
        ...(await this.db.importJobs
          .filter((j) => j.textId === id)
          .primaryKeys()),
      );
      await this.db.importJobs.bulkDelete(jobs);
      await this.db.texts.delete(id);
      await this.db.textStates.delete(id);
      const removed =
        (await this.db.settings.get("libraryRemoved"))?.value || [];
      await this.db.settings.put({
        id: "libraryRemoved",
        value: [...new Set([...removed, id])],
      });
      const draft = await this.db.settings.get("draft");
      if (draft?.value?.textId === id) await this.db.settings.delete("draft");
    });
    jobs.forEach(releaseImport);
  }
  async clearLibrary(systemIds = []) {
    const jobs = [];
    await this.db.transaction("rw", this.db.tables, async () => {
      jobs.push(...(await this.db.importJobs.toCollection().primaryKeys()));
      const removed =
        (await this.db.settings.get("libraryRemoved"))?.value || [];
      const ids = [
        ...new Set(
          [
            ...removed,
            ...systemIds,
            ...(await this.db.texts.toCollection().primaryKeys()),
            ...(await this.db.textStates.toCollection().primaryKeys()),
            ...(await this.db.importJobs.toArray()).map((j) => j.textId),
            ...(await this.db.sessions.toArray()).map((s) => s.textId),
            ...(await this.db.annotations.toArray()).map((a) => a.textId),
            (await this.db.settings.get("draft"))?.value?.textId,
          ].filter((id) => typeof id === "string" && id),
        ),
      ];
      for (const table of [
        "texts",
        "textChunks",
        "importJobs",
        "textStates",
        "annotations",
        "sessions",
        "answers",
      ])
        await this.db[table].clear();
      await this.db.settings.delete("draft");
      await this.db.settings.put({ id: "libraryRemoved", value: ids });
    });
    jobs.forEach(releaseImport);
  }
  async clearHistory() {
    await this.db.transaction(
      "rw",
      [this.db.sessions, this.db.answers],
      async () => {
        await this.db.sessions.clear();
        await this.db.answers.clear();
      },
    );
  }
}
export function validateBackup(data) {
  const invalid = () => {
    throw Error("invalidBackup");
  };
  const isId = (value) =>
    typeof value === "string" && value.length > 0 && value.length <= 200;
  const isString = (value, max = Infinity) =>
    typeof value === "string" && value.length <= max;
  const isNonnegative = (value) => Number.isFinite(value) && value >= 0;
  const language = (value) => ["ru", "en", "tr", "ar"].includes(value);
  if (
    !data ||
    ![1, 2, 3].includes(data.version) ||
    !["texts", "sessions", "answers", "settings"].every(
      (k) => Array.isArray(data[k]) && data[k].every((r) => r && isId(r.id)),
    )
  )
    invalid();
  for (const key of ["readingGoals", "textStates", "annotations"]) {
    if (
      (data.version >= 2 || data[key] !== undefined) &&
      (!Array.isArray(data[key]) || !data[key].every((r) => r && isId(r.id)))
    )
      invalid();
  }
  for (const key of [
    "texts",
    "sessions",
    "answers",
    "settings",
    "readingGoals",
    "textStates",
    "annotations",
  ]) {
    const rows = data[key] || [];
    if (new Set(rows.map((row) => row.id)).size !== rows.length) invalid();
  }
  if (data.version === 3 && !Array.isArray(data.textChunks)) invalid();
  const groups = new Map();
  const sources = new Map(
    [
      ...data.texts,
      ...data.sessions.map((s) => s.textSnapshot).filter(Boolean),
    ].map((t) => [t.contentKey, t]),
  );
  if (
    new Set((data.textChunks || []).map((c) => c?.id)).size !==
    (data.textChunks || []).length
  )
    invalid();
  for (const c of data.textChunks || []) {
    if (
      !c ||
      !isId(c.id) ||
      !isId(c.textId) ||
      !isId(c.contentKey) ||
      !Number.isSafeInteger(c.chunkIndex) ||
      c.chunkIndex < 0 ||
      !isString(c.content) ||
      ![
        "wordCount",
        "characterCount",
        "wordStart",
        "characterStart",
        "start",
      ].every((k) => Number.isSafeInteger(c[k]) && c[k] >= 0)
    )
      invalid();
    const metrics = TextAnalyzer.analyze(
      c.content,
      c.language || sources.get(c.contentKey)?.language || "en",
    );
    if (
      metrics.words !== c.wordCount ||
      metrics.characters !== c.characterCount
    )
      invalid();
    if (!groups.has(c.contentKey)) groups.set(c.contentKey, []);
    groups.get(c.contentKey).push(c);
  }
  for (const rows of groups.values()) {
    rows.sort((a, b) => a.chunkIndex - b.chunkIndex);
    let word = 0,
      character = 0,
      start = 0;
    for (let i = 0; i < rows.length; i++) {
      const c = rows[i];
      if (
        c.chunkIndex !== i ||
        c.wordStart !== word ||
        c.start !== start ||
        c.characterStart !== character
      )
        invalid();
      word += c.wordCount;
      character += c.characterCount;
      start += [...c.content].length;
    }
  }
  for (const state of data.textStates || []) {
    try {
      validateTextState(state);
      if (
        state.readingPreferences !== undefined &&
        !validDocumentPreferences(state.readingPreferences)
      )
        invalid();
      if (state.readingResume) {
        const r = state.readingResume;
        if (
          !Number.isFinite(r.wordPosition) ||
          r.wordPosition < 0 ||
          !Number.isFinite(r.elapsed) ||
          r.elapsed < 0 ||
          !validDocumentPreferences(r.readingPreferences) ||
          (r.blockWait !== undefined &&
            (!Number.isFinite(r.blockWait) ||
              r.blockWait < 0 ||
              r.blockWait > 10)) ||
          (r.blockTailBeat !== undefined &&
            (!Number.isFinite(r.blockTailBeat) || r.blockTailBeat < 0))
        )
          invalid();
      }
    } catch {
      invalid();
    }
  }
  for (const annotation of data.annotations || []) {
    try {
      validateAnnotation(annotation);
    } catch {
      invalid();
    }
  }
  const checkText = (text) => {
    try {
      validateText(text);
    } catch {
      invalid();
    }
    if (text.chunked) {
      const rows = groups.get(text.contentKey);
      if (
        !rows ||
        rows.length !== text.chunkCount ||
        rows.reduce((n, c) => n + c.wordCount, 0) !== text.wordCount ||
        rows.reduce((n, c) => n + c.characterCount, 0) !==
          text.characterCount ||
        rows.reduce((n, c) => n + [...c.content].length, 0) !==
          text.codePointCount ||
        rows.some((c) => c.textId !== text.id)
      )
        invalid();
    }
    if (text.originalContentKey && !groups.has(text.originalContentKey))
      invalid();
    if (text.originalBody !== undefined && !isString(text.originalBody))
      invalid();
  };
  for (const goal of data.readingGoals || []) {
    try {
      validateGoal(goal);
    } catch {
      invalid();
    }
    if (!Number.isFinite(Date.parse(goal.createdAt))) invalid();
  }
  for (const text of data.texts) checkText(text);

  for (const session of data.sessions) {
    if (
      !isId(session.textId) ||
      !isString(session.title, 500) ||
      !isString(session.algorithmVersion, 100) ||
      ![
        "wpm",
        "cpm",
        "seconds",
        "words",
        "characters",
        "correctAnswers",
        "totalQuestions",
      ].every((k) => isNonnegative(session[k])) ||
      session.seconds <= 0 ||
      !language(session.language) ||
      !Number.isFinite(Date.parse(session.date)) ||
      session.correctAnswers > session.totalQuestions ||
      !(
        session.comprehension === null ||
        (Number.isFinite(session.comprehension) &&
          session.comprehension >= 0 &&
          session.comprehension <= 100)
      )
    )
      invalid();
    if (session.textSnapshot !== undefined) {
      checkText(session.textSnapshot);
      if (
        session.textSnapshot.id !== session.textId ||
        session.textSnapshot.language !== session.language ||
        session.textSnapshot.questions.length !== session.totalQuestions
      )
        invalid();
    }
  }
  for (const answer of data.answers)
    if (
      !isId(answer.sessionId) ||
      !Number.isInteger(answer.question) ||
      answer.question < 0 ||
      answer.question >= 20 ||
      !Number.isInteger(answer.answer) ||
      answer.answer < 0 ||
      answer.answer > 4
    )
      invalid();
  for (const setting of data.settings) {
    if (!["preferences", "draft", "libraryRemoved"].includes(setting.id))
      invalid();
    if (
      setting.id === "libraryRemoved" &&
      (!Array.isArray(setting.value) || !setting.value.every(isId))
    )
      invalid();
    const value = setting.value;
    if (
      setting.id === "preferences" &&
      (!["ru", "en", "tr", "ar"].includes(value?.uiLanguage) ||
        !language(value?.readingLanguage) ||
        !["light", "dark", "system"].includes(value?.theme) ||
        !(
          Number.isFinite(value?.fontSize) &&
          value.fontSize >= 16 &&
          value.fontSize <= 64
        ) ||
        !(
          Number.isFinite(value?.lineHeight) &&
          value.lineHeight >= 1.2 &&
          value.lineHeight <= 2.5
        ) ||
        !backgrounds.includes(value?.background) ||
        !validReadingPreferences(value))
    )
      invalid();
    if (
      setting.id === "draft" &&
      (!isId(value?.id) ||
        !isId(value?.textId) ||
        !isNonnegative(value?.elapsed) ||
        !["reading", "quiz"].includes(value?.stage) ||
        (value.scroll !== undefined &&
          (!isNonnegative(value.scroll) || value.scroll > 100)) ||
        (value.selected !== undefined &&
          (!Array.isArray(value.selected) ||
            value.selected.length > 20 ||
            !value.selected.every(
              (a) => Number.isInteger(a) && a >= 0 && a <= 4,
            ))) ||
        (value.questionIndex !== undefined &&
          (!Number.isInteger(value.questionIndex) ||
            value.questionIndex < 0 ||
            value.questionIndex >= 20)))
    )
      invalid();
    if (setting.id === "draft") {
      if (
        value.blockTailBeat !== undefined &&
        (!Number.isFinite(value.blockTailBeat) || value.blockTailBeat < 0)
      )
        invalid();
      if (
        value.readingPreferences !== undefined &&
        !validDocumentPreferences(value.readingPreferences)
      )
        invalid();
      if (
        value.blockWait !== undefined &&
        (!Number.isFinite(value.blockWait) ||
          value.blockWait < 0 ||
          value.blockWait > 10)
      )
        invalid();
      if (
        value.blockPosition !== undefined &&
        (!Number.isSafeInteger(value.blockPosition?.index) ||
          value.blockPosition.index < 0 ||
          !Number.isSafeInteger(value.blockPosition?.startWord) ||
          value.blockPosition.startWord < 0)
      )
        invalid();
      if (
        value.wordPosition !== undefined &&
        (!Number.isFinite(value.wordPosition) ||
          value.wordPosition < 0 ||
          !Number.isSafeInteger(Math.floor(value.wordPosition)))
      )
        invalid();
      if (
        value.anchorOffset !== undefined &&
        (!Number.isInteger(value.anchorOffset) ||
          value.anchorOffset < 0 ||
          !Number.isSafeInteger(value.anchorOffset))
      )
        invalid();
      if (value.textSnapshot !== undefined) {
        checkText(value.textSnapshot);
        if (
          value.textSnapshot.id !== value.textId ||
          value.anchorOffset >
            (value.textSnapshot.chunked
              ? value.textSnapshot.codePointCount
              : [...value.textSnapshot.body].length) ||
          value.selected?.length > value.textSnapshot.questions.length ||
          (value.stage === "quiz" &&
            value.textSnapshot.questions.length > 0 &&
            value.questionIndex >= value.textSnapshot.questions.length)
        )
          invalid();
      }
    }
  }
}
export async function importTxt(file, language) {
  if (!/\.txt$/i.test(file.name)) throw Error("invalidFormat");
  let body;
  try {
    body = new TextDecoder("utf-8", { fatal: true })
      .decode(await file.arrayBuffer())
      .replace(/^\uFEFF/, "")
      .trim();
  } catch {
    throw Error("encoding");
  }
  if (!body || !TextAnalyzer.analyze(body, language).words)
    throw Error("emptyFile");
  return {
    id: crypto.randomUUID(),
    title: file.name.replace(/\.txt$/i, ""),
    body,
    language,
    difficulty: "intermediate",
    category: "personal",
    questions: [],
    imported: true,
  };
}
export const storage = new Storage();
