import React, { useState } from "react";
import { Button, Input, Select } from "../../components/ui";
import { CATEGORIES, DIFFICULTIES, validateText } from "../../core/texts";
import { languages } from "../../services/localization";
export default function TextEditor({ text, t, onSave, onCancel }) {
  const [value, setValue] = useState({ ...text }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const patch = (key, v) => setValue((prev) => ({ ...prev, [key]: v }));
  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const candidate = { ...value };
      if (text.body !== candidate.body) {
        delete candidate.sections;
        candidate.chunked = false;
        delete candidate.contentKey;
        delete candidate.chunkCount;
        delete candidate.wordCount;
        delete candidate.characterCount;
        delete candidate.codePointCount;
      }
      if (candidate.chunked) candidate.body = "";
      validateText(candidate);
      await onSave(candidate);
      onCancel();
    } catch (e) {
      setError(e.message === "invalidText" ? "invalidText" : "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack-form text-editor" onSubmit={submit}>
      <label className="select-label">
        <span>{t("textTitle")}</span>
        <Input
          required
          maxLength={500}
          dir="auto"
          value={value.title}
          onChange={(e) => patch("title", e.target.value)}
        />
      </label>
      <div className="settings-grid">
        <Select
          label={t("readingLanguage")}
          value={value.language}
          onChange={(e) => patch("language", e.target.value)}
        >
          {Object.entries(languages).map(([key, label]) => (
            <option key={key} value={key}>
              {t("language" + key)}
            </option>
          ))}
        </Select>
        <Select
          label={t("category")}
          value={value.category}
          onChange={(e) => patch("category", e.target.value)}
        >
          {CATEGORIES.map((key) => (
            <option key={key} value={key}>
              {t(key)}
            </option>
          ))}
        </Select>
        <Select
          label={t("difficulty")}
          value={value.difficulty}
          onChange={(e) => patch("difficulty", e.target.value)}
        >
          {DIFFICULTIES.map((key) => (
            <option key={key} value={key}>
              {t(key)}
            </option>
          ))}
        </Select>
      </div>
      <label className="select-label">
        <span>{t("textBody")}</span>
        <textarea
          className="input text-body-editor"
          required
          dir={value.language === "ar" ? "rtl" : "ltr"}
          lang={value.language}
          value={value.body}
          onChange={(e) => patch("body", e.target.value)}
        />
      </label>
      <p className="muted small">{t("textEditHint")}</p>
      {text.originalBody && (
        <details>
          <summary>{t("originalText")}</summary>
          <pre className="original-source" dir="auto" lang={text.language}>
            {text.originalBody}
          </pre>
        </details>
      )}
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <div className="actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button type="submit" disabled={busy}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
