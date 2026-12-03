import { validChunked } from "./content";
import { TextAnalyzer } from "./reading";
import { validateQuestions } from "./questions";
export const CATEGORIES = ["nature", "culture", "science", "personal"];
export const DIFFICULTIES = ["beginner", "intermediate", "advanced"];
export function validateText(text) {
  if (
    !text ||
    typeof text.id !== "string" ||
    !text.id ||
    text.id.length > 200 ||
    typeof text.title !== "string" ||
    !text.title.trim() ||
    text.title.length > 500 ||
    typeof text.body !== "string" ||
    !["ru", "en", "tr", "ar"].includes(text.language) ||
    !CATEGORIES.includes(text.category) ||
    !DIFFICULTIES.includes(text.difficulty) ||
    !(text.chunked
      ? validChunked(text)
      : TextAnalyzer.analyze(text.body, text.language).words)
  )
    throw Error("invalidText");
  if (
    text.sections !== undefined &&
    (!Array.isArray(text.sections) ||
      text.sections.some(
        (s, i) =>
          !s ||
          typeof s.title !== "string" ||
          s.title.length > 500 ||
          !Number.isInteger(s.start) ||
          s.start < 0 ||
          s.start >=
            (text.chunked ? text.codePointCount : [...text.body].length) ||
          (i > 0 && s.start <= text.sections[i - 1].start) ||
          (s.page !== undefined &&
            (!Number.isInteger(s.page) ||
              s.page < 1 ||
              !Number.isSafeInteger(s.page))),
      ))
  )
    throw Error("invalidText");
  if (
    text.sourceFormat !== undefined &&
    !["txt", "epub", "pdf", "docx", "md", "html", "htm"].includes(
      text.sourceFormat,
    )
  )
    throw Error("invalidText");
  validateQuestions(text.questions);
  return text;
}
export function validateCatalog(texts) {
  const ids = new Set();
  for (const text of texts) {
    validateText(text);
    if (ids.has(text.id)) throw Error("duplicateText");
    ids.add(text.id);
  }
  return texts;
}

export function validateTextState(state) {
  if (
    !state ||
    typeof state.id !== "string" ||
    !state.id ||
    state.id.length > 200 ||
    typeof state.favorite !== "boolean" ||
    (state.deleted !== undefined && typeof state.deleted !== "boolean") ||
    !Number.isFinite(state.progress) ||
    state.progress < 0 ||
    state.progress > 100 ||
    ["lastReadAt", "lastOpenedAt"].some(
      (k) => state[k] !== undefined && !Number.isFinite(Date.parse(state[k])),
    )
  )
    throw Error("invalidTextState");
  return state;
}
