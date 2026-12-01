export const MAX_QUESTIONS = 20;
export function validateQuestions(questions) {
  if (!Array.isArray(questions) || questions.length > MAX_QUESTIONS)
    throw Error("invalidQuestions");
  for (const q of questions) {
    if (
      !q ||
      typeof q.prompt !== "string" ||
      !q.prompt.trim() ||
      q.prompt.length > 2000 ||
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      q.options.length > 5 ||
      q.options.some(
        (option) =>
          typeof option !== "string" || !option.trim() || option.length > 2000,
      ) ||
      !Number.isInteger(q.correct) ||
      q.correct < 0 ||
      q.correct >= q.options.length
    )
      throw Error("invalidQuestions");
  }
  if (
    questions.some(
      (q) =>
        new Set(q.options.map((o) => o.trim().normalize("NFC"))).size !==
        q.options.length,
    )
  )
    throw Error("invalidQuestions");
  return questions;
}
export function moveQuestion(questions, index, direction) {
  const next = [...questions],
    target = index + direction;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export function removeOption(question, index) {
  if (question.options.length <= 2) return question;
  return {
    ...question,
    options: question.options.filter((_, i) => i !== index),
    correct:
      question.correct === index
        ? null
        : question.correct > index
          ? question.correct - 1
          : question.correct,
  };
}
