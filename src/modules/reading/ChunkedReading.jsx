import React, { useEffect, useRef, useState } from "react";
import Reading from "./Reading";
import { storage } from "../../services/storage";
import {
  loadReadingWindow,
  globalReadingDraft,
  ReadingRequest,
} from "../../services/readerDocument";
import { Button, LoadingState } from "../../components/ui";
export default function ChunkedReading(props) {
  const { text, draft, t } = props;
  const [windowData, setWindowData] = useState(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(false);
  const index = useRef(null),
    requests = useRef(new ReadingRequest()),
    changing = useRef(false),
    version = useRef(0),
    live = useRef(true),
    last = useRef(draft);
  async function load(
    globalDraft,
    running = false,
    resetRate = false,
    blockEdge = null,
  ) {
    const token = requests.current.begin();
    changing.current = true;
    setLoading(true);
    setError(false);
    try {
      const result = await loadReadingWindow(
        storage,
        text,
        globalDraft,
        index.current,
      );
      if (!live.current || !requests.current.current(token)) return;
      index.current = result.index;
      setWindowData({
        ...result,
        running,
        resetRate,
        blockEdge,
        version: ++version.current,
      });
    } catch {
      if (live.current && requests.current.current(token)) setError(true);
    } finally {
      if (live.current && requests.current.current(token)) {
        changing.current = false;
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    live.current = true;
    index.current = null;
    load(draft, props.autoStart);
    return () => {
      live.current = false;
      requests.current.cancel();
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
  const globalize = (value) =>
    globalReadingDraft(value, windowData.info, draft.textSnapshot);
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
      <div
        className="chunk-reading-content"
        inert={loading || error ? true : undefined}
      >
        <Reading
          {...props}
          text={{ ...text, body: windowData.body, chunked: false }}
          documentMeta={text}
          draft={windowData.draft}
          windowInfo={windowData.info}
          windowVersion={windowData.version}
          windowBlockEdge={windowData.blockEdge}
          resumeWindow={windowData.running}
          resetWindowRate={windowData.resetRate}
          autoStart={false}
          onWindowShift={(value, running) => transition(value, running)}
          onSeekGlobal={(position, value, running, blockEdge) => {
            const global = { ...globalize(value), wordPosition: position };
            delete global.anchorOffset;
            last.current = global;
            props.onSave(global);
            load(global, running, true, blockEdge);
          }}
          onSeekOffset={(offset, value, running) =>
            transition(value, running, offset)
          }
          onLoadWhole={() => storage.fullText(text)}
          onSave={(value) => {
            if (changing.current) return;
            const global = globalize(value);
            last.current = global;
            props.onSave(global);
          }}
          onNavigateSection={async (section, value) => {
            if (changing.current || loading || error) return false;
            return (
              (await props.onNavigateSection?.(section, globalize(value))) ===
              true
            );
          }}
          onBack={(value) => props.onBack(globalize(value))}
          onFinish={(value) => props.onFinish(globalize(value))}
        />
      </div>
      {loading && (
        <div className="chunk-loading" role="status">
          {t("loading")}
        </div>
      )}
      {error && (
        <div className="chunk-error" role="alert">
          {t("error")}{" "}
          <Button onClick={() => load(last.current)}>{t("retry")}</Button>
        </div>
      )}
    </>
  );
}
