import { directionFor } from "../../services/localization";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import { textParagraphs } from "../../core/annotations";
import React, { useEffect, useState } from "react";
import { contentIndex } from "../../services/contentStore";
import { storage } from "../../services/storage";
import { Button } from "../../components/ui";
export default function ContentSource({ text, t }) {
  const [chunks, setChunks] = useState(null),
    [index, setIndex] = useState(0),
    [error, setError] = useState(false),
    [content, setContent] = useState("");
  useEffect(() => {
    let live = true;
    if (text.chunked)
      contentIndex(storage, text.contentKey)
        .then((rows) => {
          if (live) setChunks(rows);
        })
        .catch(() => {
          if (live) setError(true);
        });
    return () => {
      live = false;
    };
  }, [text.contentKey]);
  useEffect(() => {
    let live = true;
    if (chunks?.[index])
      storage.db.textChunks.get(chunks[index].id).then((row) => {
        if (live) setContent(row?.content || "");
      });
    return () => {
      live = false;
    };
  }, [chunks, index]);
  return (
    <>
      <article
        className="saved-source"
        lang={text.language}
        dir={text.language === "ar" ? "rtl" : "ltr"}
      >
        {error ? (
          <p dir={directionFor(t.locale)} lang={t.locale}>
            {t("error")}
          </p>
        ) : text.chunked && !chunks ? (
          <p dir={directionFor(t.locale)} lang={t.locale}>
            {t("loading")}
          </p>
        ) : (
          textParagraphs(text.chunked ? content : text.body).map((p, i) => (
            <p
              key={i}
              dir={contentDirection(p.body)}
              style={{ whiteSpace: "pre-wrap" }}
            >
              <BidiText text={p.body} />
            </p>
          ))
        )}
      </article>
      {chunks && (
        <div className="actions">
          <Button
            variant="text"
            disabled={!index}
            onClick={() => setIndex(index - 1)}
          >
            {t("previousSection")}
          </Button>
          <span>
            {index + 1} / {chunks.length}
          </span>
          <Button
            variant="text"
            disabled={index >= chunks.length - 1}
            onClick={() => setIndex(index + 1)}
          >
            {t("nextSection")}
          </Button>
        </div>
      )}
    </>
  );
}
