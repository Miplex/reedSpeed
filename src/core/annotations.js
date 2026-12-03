export const OFFSET_VERSION = "unicode-codepoint-v1";
export function bodyFingerprint(body) {
  let hash = 2166136261;
  for (const c of body) {
    hash ^= c.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `cp1-${(hash >>> 0).toString(16)}-${[...body].length}`;
}
export function createAnnotation(
  text,
  { type = "note", start = 0, end = 0, note = "" },
) {
  const points = [...text.body];
  if (
    !["note", "bookmark", "fragment"].includes(type) ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start ||
    end > points.length ||
    typeof note !== "string" ||
    note.length > 10000 ||
    (type === "fragment" && start === end) ||
    (type === "note" && start === end && !note.trim())
  )
    throw Error("invalidAnnotation");
  return {
    id: crypto.randomUUID(),
    textId: text.id,
    type,
    start,
    end,
    note,
    quote: points.slice(start, end).join(""),
    prefix: points.slice(Math.max(0, start - 24), start).join(""),
    suffix: points.slice(end, end + 24).join(""),
    bodyHash: bodyFingerprint(text.body),
    ...(text.contentKey ? { contentKey: text.contentKey } : {}),
    offsetVersion: OFFSET_VERSION,
    createdAt: new Date().toISOString(),
  };
}
export function validateAnnotation(a) {
  if (
    !a ||
    !["note", "bookmark", "fragment"].includes(a.type) ||
    typeof a.textId !== "string" ||
    !a.textId ||
    !Number.isInteger(a.start) ||
    !Number.isInteger(a.end) ||
    a.start < 0 ||
    !Number.isSafeInteger(a.end) ||
    a.end < a.start ||
    typeof a.quote !== "string" ||
    [...a.quote].length !== a.end - a.start ||
    typeof a.note !== "string" ||
    a.note.length > 10000 ||
    typeof a.prefix !== "string" ||
    [...a.prefix].length > 24 ||
    typeof a.suffix !== "string" ||
    [...a.suffix].length > 24 ||
    typeof a.bodyHash !== "string" ||
    a.bodyHash.length > 100 ||
    a.textId.length > 200 ||
    a.offsetVersion !== OFFSET_VERSION ||
    !Number.isFinite(Date.parse(a.createdAt)) ||
    (a.type === "fragment" && !a.quote) ||
    (a.type === "note" && !a.quote && !a.note.trim())
  )
    throw Error("invalidAnnotation");
  return a;
}
export function resolveAnnotation(a, body, contentKey) {
  if (a.type === "note" && !a.quote && a.start === a.end)
    return { status: "unplaced" };
  const points = [...body];
  if (
    ((a.contentKey && a.contentKey === contentKey) ||
      bodyFingerprint(body) === a.bodyHash) &&
    points.slice(a.start, a.end).join("") === a.quote
  )
    return { status: "valid", start: a.start, end: a.end };
  if (!a.quote) return { status: "orphaned" };
  const candidates = [];
  let from = 0;
  while (from <= body.length) {
    const index = body.indexOf(a.quote, from);
    if (index < 0) break;
    const start = [...body.slice(0, index)].length;
    const end = start + [...a.quote].length;
    candidates.push({ start, end });
    from = index + 1;
  }
  if (candidates.length === 1) return { status: "relocated", ...candidates[0] };
  const contextual = candidates.filter(
    ({ start, end }) =>
      points
        .slice(Math.max(0, start - [...a.prefix].length), start)
        .join("") === a.prefix &&
      points.slice(end, end + [...a.suffix].length).join("") === a.suffix,
  );
  return contextual.length === 1
    ? { status: "relocated", ...contextual[0] }
    : { status: "orphaned" };
}
export function textParagraphs(body) {
  // Keep the original delimiters: source offsets must not assume two LF units.
  const boundary =
    /(?:\r\n|\r(?!\n)|\n)[\t ]*(?:\r\n|\r(?!\n)|\n)(?:[\t ]*(?:\r\n|\r(?!\n)|\n))*/gu;
  const paragraphs = [];
  let from = 0,
    start = 0;
  const add = (end, separator) => {
    const text = body.slice(from, end),
      pointEnd = start + [...text].length;
    paragraphs.push({
      body: text,
      start,
      end: pointEnd,
      utfStart: from,
      utfEnd: end,
      separator,
    });
    from = end + separator.length;
    start = pointEnd + [...separator].length;
  };
  for (const match of body.matchAll(boundary)) add(match.index, match[0]);
  add(body.length, "");
  return paragraphs;
}
/** Convert DOM Range endpoints to code-point offsets in the unchanged original body. */
export function selectedOffsets(article, selection, mapOffset) {
  if (!article || !selection || selection.isCollapsed || !selection.rangeCount)
    return null;
  const range = selection.getRangeAt(0);
  if (
    !article.contains(range.startContainer) ||
    !article.contains(range.endContainer)
  )
    return null;
  const endpoint = (node, offset) => {
    const element = node.nodeType === 3 ? node.parentElement : node;
    const paragraph = element.closest?.("p[data-start]");
    if (!paragraph || !article.contains(paragraph)) return null;
    const prefix = paragraph.ownerDocument.createRange();
    prefix.selectNodeContents(paragraph);
    prefix.setEnd(node, offset);
    return (
      Number(paragraph.dataset.start) +
      (mapOffset
        ? mapOffset(paragraph, prefix.toString().length)
        : [...prefix.toString()].length)
    );
  };
  const start = endpoint(range.startContainer, range.startOffset),
    end = endpoint(range.endContainer, range.endOffset);
  return start !== null && end !== null && end > start ? { start, end } : null;
}
