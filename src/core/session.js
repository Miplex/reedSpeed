import { textMetrics } from "./content";
import { snapshotText } from "./history";
import { TextAnalyzer, MetricsCalculator } from "./reading";
export class SessionManager {
  constructor(storage) {
    this.storage = storage;
  }
  async complete(text, draft, selected = []) {
    if (!Number.isFinite(draft.elapsed) || draft.elapsed <= 0)
      throw Error("invalidTime");
    const stats = textMetrics(text);
    const questions = text.questions || [];
    if (
      questions.length &&
      (selected.length !== questions.length ||
        Array.from({ length: questions.length }, (_, i) => selected[i]).some(
          (a, i) =>
            !Number.isInteger(a) || typeof questions[i].options[a] !== "string",
        ))
    )
      throw Error("incompleteQuiz");
    const correctAnswers = questions.reduce(
      (n, q, i) => n + (selected[i] === q.correct ? 1 : 0),
      0,
    );
    const seconds = draft.elapsed / 1000;
    const result = {
      id: draft.id,
      textId: text.id,
      title: text.title,
      language: text.language,
      date: new Date().toISOString(),
      textSnapshot: snapshotText(text),
      ...stats,
      seconds,
      correctAnswers,
      totalQuestions: questions.length,
      ...MetricsCalculator.calculate({
        ...stats,
        seconds,
        correctAnswers,
        totalQuestions: questions.length,
      }),
    };
    await this.storage.db.transaction(
      "rw",
      [
        this.storage.db.sessions,
        this.storage.db.answers,
        this.storage.db.settings,
        this.storage.db.textStates,
      ],
      async () => {
        const removed =
          (await this.storage.db.settings.get("libraryRemoved"))?.value || [];
        if (removed.includes(text.id)) throw Error("documentError");
        await this.storage.db.sessions.put(result);
        await this.storage.db.answers.bulkPut(
          selected.map((answer, index) => ({
            id: `${draft.id}-${index}`,
            sessionId: draft.id,
            question: index,
            answer,
          })),
        );
        const previous = await this.storage.db.textStates.get(text.id);
        await this.storage.db.textStates.put({
          id: text.id,
          favorite: false,
          ...previous,
          progress: 100,
          readingResume: null,
          ...(draft.readingPreferences
            ? { readingPreferences: draft.readingPreferences }
            : {}),
          lastReadAt: result.date,
        });
        await this.storage.draft(null);
      },
    );
    return result;
  }
}
