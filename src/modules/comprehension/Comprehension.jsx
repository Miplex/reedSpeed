import { formatNumber } from "../../services/localization";
import React, { useState } from "react";
import { ArrowRight, Check, X, RotateCcw } from "lucide-react";
import {
  Button,
  Card,
  Badge,
  ProgressBar,
  EmptyState,
  IconButton,
  ConfirmDialog,
  Select,
} from "../../components/ui";
import { resetQuiz, leaveQuiz, quizStarted } from "../../core/quiz";
import { arabicText } from "../../core/arabic";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
export default function Comprehension({
  text,
  draft,
  t,
  onSave,
  onComplete,
  onReturn,
}) {
  const questions = text.questions || [];
  const [answers, setAnswers] = useState(draft.selected || []),
    [index, setIndex] = useState(
      Math.min(draft.questionIndex || 0, Math.max(0, questions.length - 1)),
    ),
    [busy, setBusy] = useState(false),
    [leaving, setLeaving] = useState(false),
    [harakat, setHarakat] = useState(
      draft.readingPreferences?.arabicHarakat || "with",
    );
  const q = questions[index],
    display = (s) => arabicText(s, text.language, harakat);
  const current = () => ({
    ...draft,
    selected: answers,
    questionIndex: index,
    readingPreferences: { ...draft.readingPreferences, arabicHarakat: harakat },
  });
  async function exit() {
    setBusy(true);
    try {
      await onReturn?.(leaveQuiz(current()));
    } finally {
      setBusy(false);
      setLeaving(false);
    }
  }
  function requestExit() {
    if (quizStarted(answers)) setLeaving(true);
    else exit();
  }
  async function restart() {
    setBusy(true);
    try {
      const next = resetQuiz(current());
      if ((await onSave(next)) !== false) {
        setAnswers([]);
        setIndex(0);
      }
    } finally {
      setBusy(false);
    }
  }
  async function complete() {
    setBusy(true);
    try {
      await onComplete(answers);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flow-container">
      <div className="quiz-navigation">
        <Button variant="text" disabled={busy} onClick={requestExit}>
          {t("returnToReading")}
        </Button>
        <div className="actions">
          <Button
            variant="text"
            disabled={busy || !questions.length}
            onClick={restart}
          >
            <RotateCcw size={17} />
            {t("restartQuiz")}
          </Button>
          <IconButton
            label={t("closeQuiz")}
            disabled={busy}
            onClick={requestExit}
          >
            <X size={20} />
          </IconButton>
        </div>
      </div>
      {text.language === "ar" && (
        <Select
          label={t("arabicDisplay")}
          value={harakat}
          onChange={(e) => {
            setHarakat(e.target.value);
            onSave({
              ...current(),
              readingPreferences: {
                ...current().readingPreferences,
                arabicHarakat: e.target.value,
              },
            });
          }}
        >
          <option value="with">{t("withHarakat")}</option>
          <option value="without">{t("withoutHarakat")}</option>
        </Select>
      )}
      {!q ? (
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
      ) : (
        <>
          <div className="flow-heading">
            <Badge>{t("comprehension")}</Badge>
            <h1>{t("quiz")}</h1>
            <p>{t("quizSub")}</p>
          </div>
          <Card className="quiz-card">
            <div className="section-heading">
              <span className="muted small">
                {t("questionPosition", {
                  current: formatNumber(index + 1, t),
                  total: formatNumber(questions.length, t),
                })}
              </span>
              <span className="small muted">
                {t("language" + text.language)}
              </span>
            </div>
            <ProgressBar
              value={((index + 1) / questions.length) * 100}
              label={t("question")}
            />
            <div
              dir={text.language === "ar" ? "rtl" : "ltr"}
              lang={text.language}
            >
              <h2 dir={contentDirection(q.prompt)}>
                <BidiText text={display(q.prompt)} />
              </h2>
              <div
                className="answer-options"
                role="group"
                aria-label={display(q.prompt)}
              >
                {q.options.map((option, i) => (
                  <button
                    key={i}
                    disabled={busy}
                    className={`answer-option ${answers[index] === i ? "chosen" : ""}`}
                    aria-pressed={answers[index] === i}
                    dir={contentDirection(option)}
                    onClick={() => {
                      const next = [...answers];
                      next[index] = i;
                      setAnswers(next);
                      onSave({ ...current(), selected: next });
                    }}
                  >
                    <span className="answer-letter">
                      {formatNumber(i + 1, t)}
                    </span>
                    <BidiText text={display(option)} />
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
                  if (index === questions.length - 1) complete();
                  else {
                    setIndex(index + 1);
                    onSave({ ...current(), questionIndex: index + 1 });
                  }
                }}
              >
                {t(index === questions.length - 1 ? "showResults" : "quizNext")}
                <ArrowRight className="directional-icon" size={17} />
              </Button>
            </div>
          </Card>
        </>
      )}
      {leaving && (
        <ConfirmDialog
          title={t("leaveQuizTitle")}
          body={t("leaveQuizBody")}
          confirm={t("returnToReading")}
          cancel={t("cancel")}
          closeLabel={t("close")}
          onClose={() => setLeaving(false)}
          onConfirm={exit}
        />
      )}
    </div>
  );
}
