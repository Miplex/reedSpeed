export const algorithmVersion = "unicode-segmenter-v1";
export class TextAnalyzer {
  static analyze(text = "", language = "en", fallback = false) {
    const normalized = text.normalize("NFC");
    const words =
      !fallback && typeof Intl.Segmenter === "function"
        ? [
            ...new Intl.Segmenter(language, { granularity: "word" }).segment(
              normalized,
            ),
          ].filter((s) => s.isWordLike).length
        : (normalized.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || [])
            .length;
    return { words, characters: [...normalized].length };
  }
}
export class Timer {
  constructor(elapsed = 0, now = () => performance.now()) {
    this.elapsed = elapsed;
    this.now = now;
    this.started = null;
  }
  start() {
    if (this.started === null) this.started = this.now();
  }
  pause() {
    if (this.started !== null) {
      this.elapsed += this.now() - this.started;
      this.started = null;
    }
  }
  seconds() {
    return (
      (this.elapsed + (this.started === null ? 0 : this.now() - this.started)) /
      1000
    );
  }
}
export class MetricsCalculator {
  static calculate({
    words,
    characters,
    seconds,
    correctAnswers = 0,
    totalQuestions = 0,
  }) {
    return {
      wpm: seconds > 0 ? Math.round((words * 60) / seconds) : 0,
      cpm: seconds > 0 ? Math.round((characters * 60) / seconds) : 0,
      comprehension:
        totalQuestions > 0
          ? Math.round((correctAnswers / totalQuestions) * 100)
          : null,
      algorithmVersion,
    };
  }
}
export class ReadingEngine {
  constructor(draft, now) {
    this.draft = draft;
    this.timer = new Timer(draft.elapsed || 0, now);
  }
  resume() {
    this.timer.start();
  }
  pause() {
    this.timer.pause();
  }
  restart() {
    this.timer.pause();
    this.timer.elapsed = 0;
    this.draft = { ...this.draft, elapsed: 0, scroll: 0, wordPosition: 0 };
  }
  snapshot() {
    return {
      ...this.draft,
      elapsed: this.timer.seconds() * 1000,
      scroll: this.draft.scroll || 0,
    };
  }
}
export const duration = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
