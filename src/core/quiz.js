export function resetQuiz(draft) {
  const { quizResult, correctAnswers, ...rest } = draft;
  return { ...rest, stage: "quiz", selected: [], questionIndex: 0 };
}
export function leaveQuiz(draft) {
  return { ...draft, stage: "reading" };
}
export const quizStarted = (answers) => answers.some(Number.isInteger);
