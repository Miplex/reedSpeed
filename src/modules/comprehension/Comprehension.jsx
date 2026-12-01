import React, { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import {
  Button,
  Card,
  Badge,
  ProgressBar,
  EmptyState,
} from "../../components/ui";
export default function Comprehension({ text, draft, t, onSave, onComplete }) {
  const [answers, setAnswers] = useState(draft.selected || []),
    [index, setIndex] = useState(
      Math.min(
        draft.questionIndex || 0,
        Math.max(0, text.questions.length - 1),
      ),
    ),
    [busy, setBusy] = useState(false);
  const q = text.questions[index];
  async function complete() {
    setBusy(true);
    try {
      await onComplete(answers);
    } finally {
      setBusy(false);
    }
  }
  if (!q)
    return (
      <div className="flow-container">
        <Card>
          <EmptyState
            title={t("noQuiz")}
            body={t("noQuizSub")}
            action={
              <Button disabled={busy} onClick={complete}>
                {t("complete")}
                <Check size={17} />
              </Button>
            }
          />
        </Card>
      </div>
    );
  return (
    <div className="flow-container">
      <div className="flow-heading">
        <Badge>{t("comprehension")}</Badge>
        <h1>{t("quiz")}</h1>
        <p>{t("quizSub")}</p>
      </div>
      <Card className="quiz-card">
        <div className="section-heading">
          <span className="muted small">
            {t("question")} {index + 1} / {text.questions.length}
          </span>
          <span className="small muted">{text.language.toUpperCase()}</span>
        </div>
        <ProgressBar
          value={((index + 1) / text.questions.length) * 100}
          label={t("question")}
        />
        <div dir={text.language === "ar" ? "rtl" : "ltr"} lang={text.language}>
          <h2>{q.prompt}</h2>
          <div className="answer-options" role="group" aria-label={q.prompt}>
            {q.options.map((option, i) => (
              <button
                key={i}
                className={`answer-option ${answers[index] === i ? "chosen" : ""}`}
                aria-pressed={answers[index] === i}
                onClick={() => {
                  const next = [...answers];
                  next[index] = i;
                  setAnswers(next);
                  onSave({ ...draft, selected: next, questionIndex: index });
                }}
              >
                <span className="answer-letter">{i + 1}</span>
                {option}
                <span className="answer-check">
                  {answers[index] === i && <Check size={17} />}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="quiz-footer">
          <Button
            disabled={answers[index] === undefined || busy}
            onClick={() => {
              if (index === text.questions.length - 1) complete();
              else {
                setIndex(index + 1);
                onSave({
                  ...draft,
                  selected: answers,
                  questionIndex: index + 1,
                });
              }
            }}
          >
            {t(index === text.questions.length - 1 ? "showResults" : "next")}
            <ArrowRight size={17} />
          </Button>
        </div>
      </Card>
    </div>
  );
}
