import React, { useEffect, useRef, useState } from "react";
import Reading from "./Reading";
import { storage } from "../../services/storage";
import { contentIndex } from "../../services/contentStore";
import { findChunk } from "../../core/content";
import { Button, LoadingState } from "../../components/ui";
export default function ChunkedReading(props) {
  const { text, draft, t } = props;
  const [windowData, setWindowData] = useState(null),
    [error, setError] = useState(false);
  const index = useRef([]),
    changing = useRef(false),
    version = useRef(0),
    live = useRef(true),
    last = useRef(draft);
  async function load(globalDraft, running = false, resetRate = false) {
    if (changing.current) return;
    changing.current = true;
    setError(false);
    try {
      if (!index.current.length)
        index.current = await contentIndex(storage, text.contentKey);
      const all = index.current;
      if (!all.length) throw Error("documentError");
      const anchor = globalDraft.anchorOffset;
      const current = Number.isSafeInteger(anchor)
        ? all.find(
            (c, i) => anchor < (all[i + 1]?.start ?? text.codePointCount),
          ) || all.at(-1)
        : findChunk(
            all,
            globalDraft.wordPosition ??
              ((globalDraft.scroll || 0) * text.wordCount) / 100,
          );
      const ci = current.chunkIndex,
        first = Math.max(0, ci - 1),
        lastIndex = Math.min(all.length - 1, ci + 1),
        metas = all.slice(first, lastIndex + 1);
      const rows = await storage.db.textChunks.bulkGet(metas.map((c) => c.id));
      if (rows.some((r) => !r)) throw Error("documentError");
      const base = rows[0];
      const localDraft = {
        ...globalDraft,
        wordPosition: Math.max(
          0,
          (globalDraft.wordPosition ?? current.wordStart) - base.wordStart,
        ),
        ...(Number.isSafeInteger(anchor)
          ? { anchorOffset: anchor - base.start }
          : {}),
      };
      const totalWindowWords = rows.reduce((n, c) => n + c.wordCount, 0);
      if (live.current)
        setWindowData({
          body: rows.map((c) => c.content).join(""),
          draft: localDraft,
          running,
          resetRate,
          version: ++version.current,
          info: {
            wordStart: base.wordStart,
            pointStart: base.start,
            totalWords: text.wordCount,
            lower: ci > 0 ? current.wordStart : null,
            upper:
              ci < all.length - 1
                ? current.wordStart + current.wordCount
                : null,
            windowWords: totalWindowWords,
          },
        });
    } catch {
      if (live.current) setError(true);
    } finally {
      changing.current = false;
    }
  }
  useEffect(() => {
    live.current = true;
    load(draft, props.autoStart);
    return () => {
      live.current = false;
    };
  }, [text.contentKey]);
  if (!windowData)
    return error ? (
      <div className="flow-container">
        <p>{t("error")}</p>
        <Button onClick={() => load(last.current)}>{t("retry")}</Button>
        <Button variant="text" onClick={() => props.onBack(last.current)}>
          {t("back")}
        </Button>
      </div>
    ) : (
      <LoadingState label={t("loading")} />
    );
  const globalize = (value) => ({
    ...value,
    wordPosition: value.wordPosition + windowData.info.wordStart,
    scroll: Math.min(
      100,
      ((value.wordPosition + windowData.info.wordStart) / text.wordCount) * 100,
    ),
    textSnapshot: draft.textSnapshot,
    ...(value.anchorOffset !== undefined
      ? { anchorOffset: value.anchorOffset + windowData.info.pointStart }
      : {}),
  });
  const transition = (value, running, offset) => {
    const global = globalize(value);
    if (offset !== undefined) {
      global.anchorOffset = offset;
      delete global.wordPosition;
    }
    last.current = global;
    props.onSave(global);
    load(global, running, offset !== undefined);
  };
  return (
    <>
      <Reading
        {...props}
        text={{ ...text, body: windowData.body, chunked: false }}
        documentMeta={text}
        draft={windowData.draft}
        windowInfo={windowData.info}
        windowVersion={windowData.version}
        resumeWindow={windowData.running}
        resetWindowRate={windowData.resetRate}
        autoStart={false}
        onWindowShift={(value, running) => transition(value, running)}
        onSeekGlobal={(position, value, running) => {
          const global = { ...globalize(value), wordPosition: position };
          delete global.anchorOffset;
          last.current = global;
          props.onSave(global);
          load(global, running, true);
        }}
        onSeekOffset={(offset, value, running) =>
          transition(value, running, offset)
        }
        onLoadWhole={() => storage.fullText(text)}
        onSave={(value) => {
          const global = globalize(value);
          last.current = global;
          props.onSave(global);
        }}
        onBack={(value) => props.onBack(globalize(value))}
        onFinish={(value) => props.onFinish(globalize(value))}
      />
      {error && (
        <div className="chunk-error" role="alert">
          {t("error")}{" "}
          <Button onClick={() => load(last.current)}>{t("retry")}</Button>
        </div>
      )}
    </>
  );
}
