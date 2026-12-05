import React, { useState } from "react";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import {
  Bookmark,
  MessageSquare,
  Trash2,
  Pencil,
  ArrowRight,
} from "lucide-react";
import { Button, IconButton, Badge, ConfirmDialog } from "../../components/ui";
import {
  createAnnotation,
  validateAnnotation,
  resolveAnnotation,
} from "../../core/annotations";
export default function Annotations({
  text,
  annotations = [],
  t,
  onSave,
  onDelete,
  onJump,
  selection = null,
}) {
  const [note, setNote] = useState(""),
    [editing, setEditing] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [deleting, setDeleting] = useState(null);
  const items = annotations
    .filter((a) => a.textId === text.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const excerpt = selection
    ? [...text.body].slice(selection.start, selection.end).join("")
    : "";
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const a = editing
        ? { ...editing, note }
        : createAnnotation(text, {
            type: selection ? "fragment" : "note",
            ...(selection || {}),
            note,
          });
      validateAnnotation(a);
      await onSave(a);
      setNote("");
      setEditing(null);
    } catch (e) {
      setError(
        e.message === "invalidAnnotation" ? "invalidAnnotation" : "error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="annotations-panel">
      <p className="muted small">{t("annotationsHint")}</p>
      <form className="stack-form" onSubmit={save}>
        {excerpt && !editing && (
          <blockquote dir={contentDirection(excerpt)} lang={text.language}>
            <BidiText text={excerpt} />
          </blockquote>
        )}
        <label className="select-label">
          <span>{t(editing ? "editNote" : "noteText")}</span>
          <textarea
            className="input"
            maxLength={10000}
            required={!selection && !editing?.quote}
            dir="auto"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="actions">
          {editing && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setEditing(null);
                setNote("");
              }}
            >
              {t("cancel")}
            </Button>
          )}
          <Button type="submit" disabled={busy}>
            {t(editing ? "save" : selection ? "saveFragment" : "saveNote")}
          </Button>
        </div>
      </form>
      <div className="annotation-list">
        {!items.length ? (
          <p className="muted">{t("annotationsEmpty")}</p>
        ) : (
          items.map((a) => {
            const resolved = resolveAnnotation(a, text.body, text.contentKey),
              canJump =
                resolved.status === "valid" || resolved.status === "relocated";
            return (
              <article key={a.id} className="annotation-item">
                <div className="annotation-heading">
                  <Badge>
                    {a.type === "bookmark" ? (
                      <Bookmark size={13} />
                    ) : (
                      <MessageSquare size={13} />
                    )}{" "}
                    {t(a.type)}
                  </Badge>
                  <div className="actions">
                    <IconButton
                      label={t("editNote")}
                      onClick={() => {
                        setEditing(a);
                        setNote(a.note);
                      }}
                    >
                      <Pencil size={16} />
                    </IconButton>
                    <IconButton
                      label={t("deleteSavedItem")}
                      onClick={() => setDeleting(a)}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                </div>
                {a.quote && (
                  <blockquote
                    dir={contentDirection(a.quote)}
                    lang={text.language}
                  >
                    <BidiText text={a.quote} />
                  </blockquote>
                )}
                {a.note && <p dir="auto">{a.note}</p>}
                {resolved.status === "orphaned" && (
                  <p className="small form-error">{t("positionInvalid")}</p>
                )}
                {resolved.status === "relocated" && (
                  <p className="small muted">{t("positionRelocated")}</p>
                )}
                {onJump && a.quote && (
                  <Button
                    variant="text"
                    disabled={!canJump}
                    onClick={() => onJump(resolved.start)}
                  >
                    {t("readFromHere")}
                    <ArrowRight className="directional-icon" size={16} />
                  </Button>
                )}
              </article>
            );
          })
        )}
      </div>
      {deleting && (
        <ConfirmDialog
          title={t("deleteSavedItem")}
          body={t("deleteSavedItemHint")}
          confirm={t("delete")}
          cancel={t("cancel")}
          closeLabel={t("close")}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await onDelete(deleting.id);
              if (editing?.id === deleting.id) {
                setEditing(null);
                setNote("");
              }
              setDeleting(null);
            } catch {
              setError("error");
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
