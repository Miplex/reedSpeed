import { storage } from "../../services/storage";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import { textMetrics } from "../../core/content";
import Annotations from "./Annotations";
import React, { useState } from "react";
import { ArrowRight, Pencil } from "lucide-react";
import { Modal, Button, Badge } from "../../components/ui";
import { TextAnalyzer } from "../../core/reading";
import { languages } from "../../services/localization";
import TextEditor from "./TextEditor";
import QuestionEditor from "./QuestionEditor";
export default function TextDetails({
  text,
  t,
  onClose,
  onStart,
  onSaveText,
  initialMode = "info",
  draft,
  annotations = [],
  onSaveAnnotation,
  onDeleteAnnotation,
}) {
  const [mode, setModeValue] = useState(initialMode),
    [loaded, setLoaded] = useState(text),
    [contentBusy, setContentBusy] = useState(false),
    [contentError, setContentError] = useState(false);
  async function setMode(next) {
    if (
      ["edit", "notes"].includes(next) &&
      (text.chunked || (next === "edit" && text.originalContentKey))
    ) {
      setContentBusy(true);
      setContentError(false);
      try {
        const value = await storage.fullText(text);
        if (next === "edit" && text.originalContentKey)
          value.originalBody = (await storage.fullText(text, true)).body;
        setLoaded(value);
        setModeValue(next);
      } catch {
        setContentError(true);
      } finally {
        setContentBusy(false);
      }
    } else setModeValue(next);
  }
  return (
    <Modal
      className="document-dialog"
      title={t(
        mode === "questions"
          ? "editQuestions"
          : mode === "edit"
            ? "editText"
            : mode === "notes"
              ? "savedPassages"
              : "ready",
      )}
      closeLabel={t("close")}
      onClose={onClose}
    >
      {contentBusy ? (
        <p role="status">{t("loading")}</p>
      ) : contentError ? (
        <>
          <p role="alert">{t("memoryCapacity")}</p>
          <Button onClick={() => setContentError(false)}>{t("back")}</Button>
        </>
      ) : mode === "notes" ? (
        <>
          <Button variant="text" onClick={() => setMode("info")}>
            {t("back")}
          </Button>
          <Annotations
            text={loaded}
            annotations={annotations}
            t={t}
            onSave={onSaveAnnotation}
            onDelete={onDeleteAnnotation}
            onJump={(offset) => onStart(text, { offset })}
          />
        </>
      ) : mode === "edit" ? (
        <TextEditor
          text={loaded}
          t={t}
          onSave={onSaveText}
          onCancel={() => setMode("info")}
        />
      ) : mode === "questions" ? (
        <QuestionEditor
          text={text}
          t={t}
          onSave={onSaveText}
          onCancel={() => setMode("info")}
        />
      ) : (
        <>
          <div className="preview-meta">
            <Badge>{t("language" + text.language)}</Badge>
            <Badge>{t(text.difficulty)}</Badge>
            <Badge>{t(text.category)}</Badge>
          </div>
          <h2
            className="preview-title"
            dir={contentDirection(text.title)}
            lang={text.language}
          >
            <BidiText text={text.title} />
          </h2>
          {text.importInfo?.textLayerWarning && (
            <p role="alert" className="form-error">
              {t("pdfUnicodeWarning")}
            </p>
          )}
          <p className="muted">
            {textMetrics(text).words} {t("words")} ·{" "}
            {Math.max(1, Math.ceil(textMetrics(text).words / 180))} {t("min")}
          </p>
          <p>{text.questions.length ? t("quizSub") : t("noQuizSub")}</p>
          <Button variant="text" onClick={() => setMode("notes")}>
            {t("savedPassages")} (
            {annotations.filter((a) => a.textId === text.id).length})
          </Button>
          {text.imported && (
            <div className="details-actions">
              <Button variant="secondary" onClick={() => setMode("edit")}>
                {t("editText")}
              </Button>
              <Button variant="secondary" onClick={() => setMode("questions")}>
                <Pencil size={17} />
                {t("editQuestions")}
              </Button>
            </div>
          )}
          <p className="small muted">{t("readySub")}</p>
          <Button onClick={() => onStart(text)}>
            {t(draft?.textId === text.id ? "continue" : "start")}
            <ArrowRight className="directional-icon" size={17} />
          </Button>
        </>
      )}
    </Modal>
  );
}
