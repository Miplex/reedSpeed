import { directionFor } from "../../services/localization";
import React, { useState } from "react";
import { ArrowUp, ArrowDown, Plus, Trash2 } from "lucide-react";
import { Button, IconButton, Input } from "../../components/ui";
import {
  MAX_QUESTIONS,
  validateQuestions,
  moveQuestion,
  removeOption,
} from "../../core/questions";
export default function QuestionEditor({ text, t, onSave, onCancel }) {
  const [questions, setQuestions] = useState(() =>
      structuredClone(text.questions),
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const patch = (index, values) =>
    setQuestions((prev) =>
      prev.map((q, i) => (i === index ? { ...q, ...values } : q)),
    );
  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      validateQuestions(questions);
      await onSave({ ...text, questions });
      onCancel();
    } catch (e) {
      setError(e.message === "invalidQuestions" ? "invalidQuestions" : "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack-form question-editor" onSubmit={submit}>
      <p className="muted small">{t("questionsHint")}</p>
      {questions.map((q, index) => (
        <fieldset key={index} className="question-fieldset">
          <legend>
            {t("question")} {index + 1}
          </legend>
          <div className="question-tools">
            <IconButton
              label={t("moveUp")}
              disabled={index === 0}
              type="button"
              onClick={() => setQuestions(moveQuestion(questions, index, -1))}
            >
              <ArrowUp size={18} />
            </IconButton>
            <IconButton
              label={t("moveDown")}
              disabled={index === questions.length - 1}
              type="button"
              onClick={() => setQuestions(moveQuestion(questions, index, 1))}
            >
              <ArrowDown size={18} />
            </IconButton>
            <IconButton
              label={t("deleteQuestion")}
              type="button"
              onClick={() =>
                setQuestions(questions.filter((_, i) => i !== index))
              }
            >
              <Trash2 size={18} />
            </IconButton>
          </div>
          <label className="select-label">
            <span>{t("questionText")}</span>
            <textarea
              className="input"
              dir={directionFor(text.language)}
              lang={text.language}
              required
              maxLength={2000}
              value={q.prompt}
              onChange={(e) => patch(index, { prompt: e.target.value })}
            />
          </label>
          <div
            className="editor-options"
            dir={directionFor(t.locale)}
            lang={t.locale}
          >
            {q.options.map((option, i) => (
              <div key={i} className="editor-option">
                <label className="radio-target">
                  <input
                    type="radio"
                    name={`correct-${index}`}
                    aria-label={`${t("correctOption")} ${i + 1}`}
                    checked={q.correct === i}
                    onChange={() => patch(index, { correct: i })}
                  />
                </label>
                <Input
                  aria-label={`${t("answerOption")} ${i + 1}`}
                  dir={directionFor(text.language)}
                  lang={text.language}
                  required
                  maxLength={2000}
                  value={option}
                  onChange={(e) =>
                    patch(index, {
                      options: q.options.map((o, n) =>
                        n === i ? e.target.value : o,
                      ),
                    })
                  }
                />
                <IconButton
                  label={`${t("removeOption")} ${i + 1}`}
                  type="button"
                  disabled={q.options.length <= 2}
                  onClick={() => patch(index, removeOption(q, i))}
                >
                  <Trash2 size={16} />
                </IconButton>
              </div>
            ))}
          </div>
          <Button
            type="button"
            variant="text"
            disabled={q.options.length >= 5}
            onClick={() => patch(index, { options: [...q.options, ""] })}
          >
            <Plus size={16} />
            {t("addOption")}
          </Button>
        </fieldset>
      ))}
      <Button
        variant="secondary"
        type="button"
        disabled={questions.length >= MAX_QUESTIONS}
        onClick={() =>
          setQuestions([
            ...questions,
            { prompt: "", options: ["", ""], correct: null },
          ])
        }
      >
        <Plus size={17} />
        {t("addQuestion")}
      </Button>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <div className="actions">
        <Button variant="secondary" type="button" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button disabled={busy} type="submit">
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
