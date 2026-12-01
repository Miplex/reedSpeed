import { TextAnalyzer } from "./reading";
export const textMetrics = (text) =>
  text.chunked
    ? { words: text.wordCount, characters: text.characterCount }
    : TextAnalyzer.analyze(text.body, text.language);
export function validChunked(text) {
  return (
    text.chunked === true &&
    typeof text.contentKey === "string" &&
    !!text.contentKey &&
    Number.isSafeInteger(text.chunkCount) &&
    text.chunkCount > 0 &&
    Number.isSafeInteger(text.wordCount) &&
    text.wordCount > 0 &&
    Number.isSafeInteger(text.characterCount) &&
    text.characterCount > 0 &&
    Number.isSafeInteger(text.codePointCount) &&
    text.codePointCount > 0
  );
}
export function findChunk(chunks, wordPosition = 0) {
  return (
    chunks.find((c) => wordPosition + 0.000001 < c.wordStart + c.wordCount) ||
    chunks.at(-1)
  );
}
