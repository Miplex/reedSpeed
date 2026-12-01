export function snapshotText(text) {
  return {
    id: text.id,
    title: text.title,
    body: text.body,
    language: text.language,
    category: text.category,
    difficulty: text.difficulty,
    questions: structuredClone(text.questions || []),
    revision: text.revision || 1,
    ...(text.chunked
      ? {
          chunked: true,
          contentKey: text.contentKey,
          originalContentKey: text.originalContentKey || text.contentKey,
          chunkCount: text.chunkCount,
          wordCount: text.wordCount,
          characterCount: text.characterCount,
          codePointCount: text.codePointCount,
        }
      : {}),
    ...(text.sourceFormat ? { sourceFormat: text.sourceFormat } : {}),
    ...(text.sections ? { sections: structuredClone(text.sections) } : {}),
  };
}
export function filterSessions(
  sessions,
  { period = "all", language = "", textId = "" } = {},
  now = Date.now(),
) {
  const oldest = period === "all" ? -Infinity : now - Number(period) * 86400000;
  return sessions
    .filter(
      (s) =>
        (!language || s.language === language) &&
        (!textId || s.textId === textId) &&
        Date.parse(s.date) >= oldest &&
        Date.parse(s.date) <= now,
    )
    .sort(
      (a, b) =>
        Date.parse(b.date) - Date.parse(a.date) || b.id.localeCompare(a.id),
    );
}
export function previousSession(sessions, current) {
  return sessions
    .filter(
      (s) =>
        s.id !== current.id &&
        s.language === current.language &&
        s.algorithmVersion === current.algorithmVersion &&
        Date.parse(s.date) < Date.parse(current.date),
    )
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
}
export function sessionIdFromHash(hash) {
  try {
    return hash.startsWith("#session/")
      ? decodeURIComponent(hash.slice(9))
      : null;
  } catch {
    return null;
  }
}
