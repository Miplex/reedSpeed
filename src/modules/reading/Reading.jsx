import { readingMaskStyle } from "../../core/readingMask";
import ReadingGuide from "./ReadingGuide";
import { guideContentY } from "../../core/guide";
import { footerHeight, footerModes, footerBounds } from "../../core/footer";
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  Pause,
  Play,
  Check,
  Settings2,
  RotateCcw,
  SkipBack,
  SkipForward,
  Maximize,
  Minimize,
  X,
  Moon,
  Sun,
} from "lucide-react";
import {
  Button,
  IconButton,
  Select,
  Modal,
  ProgressBar,
} from "../../components/ui";
import Annotations from "../library/Annotations";
import Appearance from "./Appearance";
import {
  createAnnotation,
  selectedOffsets,
  textParagraphs,
} from "../../core/annotations";
import { ReadingEngine, duration } from "../../core/reading";
import {
  wordRanges,
  buildGeometry,
  interpolate,
  wordsAtLine,
  clampSpeed,
  readingDefaults,
} from "../../core/prompter";

export default function Reading({
  text,
  draft,
  settings,
  updateSettings,
  t,
  onSave,
  onFinish,
  onBack,
  isDark = false,
  autoStart = false,
  onLaunched,
  annotations = [],
  onSaveAnnotation,
  onDeleteAnnotation,
  documentMeta = null,
  windowInfo = null,
  windowVersion = 0,
  resumeWindow = false,
  resetWindowRate = false,
  onWindowShift,
  onSeekGlobal,
  onSeekOffset,
  onLoadWhole,
}) {
  const prefs = { ...readingDefaults, ...settings };
  const guidePosition = useRef(prefs.guidePosition),
    guideDragging = useRef(false);
  const operations = useRef({}),
    countRef = useRef(0),
    shifting = useRef(false);
  const [noteText, setNoteText] = useState(null),
    [noteLoadError, setNoteLoadError] = useState(false);
  const baseWord = windowInfo?.wordStart || 0,
    basePoint = windowInfo?.pointStart || 0;

  const [chromeHidden, setChromeHidden] = useState(false),
    [viewportHeight, setViewportHeight] = useState(
      typeof window === "undefined" ? 800 : window.innerHeight,
    );
  const hideTimer = useRef(null),
    drag = useRef(null);
  const root = useRef(null),
    area = useRef(null),
    article = useRef(null);
  const engine = useRef(new ReadingEngine(draft));
  const words = useMemo(
    () => wordRanges(text.body, text.language),
    [text.body, text.language],
  );
  countRef.current = words.length;
  const paragraphs = useMemo(() => textParagraphs(text.body), [text.body]);
  const geometry = useRef([]),
    position = useRef(draft.wordPosition ?? 0),
    beat = useRef(0),
    expectedScroll = useRef(0),
    measured = useRef(false);
  const active = useRef(autoStart),
    prefsRef = useRef(prefs),
    callbacks = useRef({ onSave });
  prefsRef.current = prefs;
  callbacks.current = { onSave };
  const [paused, setPaused] = useState(!autoStart),
    [seconds, setSeconds] = useState((draft.elapsed || 0) / 1000),
    [read, setRead] = useState(Math.floor(position.current));
  const [panel, setPanel] = useState(false),
    [fullscreen, setFullscreen] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selection, setSelection] = useState(null),
    [notes, setNotes] = useState(false);
  const rateOrigin = useRef({
    position: position.current + baseWord,
    seconds: (draft.elapsed || 0) / 1000,
  });
  const paceSeconds = seconds - rateOrigin.current.seconds;
  const effectiveFooter = chromeHidden ? "hidden" : prefs.footerMode;
  function changeFooterMode(footerMode) {
    updateSettings({
      footerMode,
      ...(footerMode === "compact"
        ? { footerHeight: 208 }
        : footerMode === "expanded"
          ? { footerHeight: Math.max(280, prefs.footerHeight) }
          : {}),
    });
  }
  function wakeChrome() {
    setChromeHidden(false);
    clearTimeout(hideTimer.current);
    if (
      active.current &&
      prefs.footerAutoHide &&
      !panel &&
      !notes &&
      !guideDragging.current
    )
      hideTimer.current = setTimeout(() => setChromeHidden(true), 3000);
  }
  useEffect(() => {
    wakeChrome();
    return () => clearTimeout(hideTimer.current);
  }, [paused, prefs.footerAutoHide, panel, notes]);
  useEffect(() => {
    const resize = () =>
      setViewportHeight(window.visualViewport?.height || window.innerHeight);
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, []);
  const totalWords = windowInfo?.totalWords || words.length,
    globalRead = baseWord + read;
  const percent = totalWords ? (globalRead / totalWords) * 100 : 0;
  function snapshot() {
    return {
      ...engine.current.snapshot(),
      wordPosition: position.current,
      scroll: words.length
        ? Math.min(100, (position.current / words.length) * 100)
        : 0,
    };
  }
  function persist() {
    callbacks.current.onSave?.(operations.current.snapshot());
  }
  function pause() {
    engine.current.pause();
    active.current = false;
    setPaused(true);
    setSeconds(engine.current.timer.seconds());
    persist();
  }
  function refreshGuide() {
    if (!area.current || !measured.current) return;
    setRead(
      wordsAtLine(
        geometry.current,
        guideContentY(
          area.current.scrollTop,
          area.current.clientHeight,
          guidePosition.current,
          prefsRef.current.guideThickness,
        ),
      ),
    );
  }
  function previewGuide(value) {
    guidePosition.current = value;
    area.current?.style.setProperty("--mask-guide-position", `${value}%`);
    refreshGuide();
  }
  function guideActivity(dragging) {
    guideDragging.current = dragging;
    clearTimeout(hideTimer.current);
    if (!dragging && active.current && prefs.footerAutoHide && !panel && !notes)
      hideTimer.current = setTimeout(() => setChromeHidden(true), 3000);
  }
  useLayoutEffect(() => {
    guidePosition.current = prefs.guidePosition;
    refreshGuide();
  }, [prefs.guidePosition, prefs.guideThickness]);
  function renderPosition() {
    const y = interpolate(geometry.current, beat.current, "beat", "y");
    const line = area.current.clientHeight * 0.38;
    expectedScroll.current = Math.max(0, y - line);
    area.current.scrollTop = expectedScroll.current;
    position.current = interpolate(
      geometry.current,
      beat.current,
      "beat",
      "word",
    );
    refreshGuide();
  }
  function seek(value) {
    if (onSeekGlobal && (value < 0 || value > words.length)) {
      const running = active.current;
      pause();
      onSeekGlobal(
        Math.max(0, Math.min(totalWords, value + baseWord)),
        snapshot(),
        running,
      );
      return;
    }
    position.current = Math.max(0, Math.min(words.length, value));
    beat.current = interpolate(
      geometry.current,
      position.current,
      "word",
      "beat",
    );
    renderPosition();
    rateOrigin.current = {
      position: position.current + baseWord,
      seconds: engine.current.timer.seconds(),
    };
    persist();
  }
  function toggle() {
    if (active.current) pause();
    else {
      if (position.current >= words.length) seek(0);
      rateOrigin.current = {
        position: position.current + baseWord,
        seconds: engine.current.timer.seconds(),
      };
      engine.current.resume();
      active.current = true;
      setPaused(false);
      persist();
    }
  }
  function jumpOffset(offset) {
    const running = active.current;
    pause();
    onSeekOffset(offset, snapshot(), running);
  }
  function maybeShift() {
    if (!onWindowShift || shifting.current) return false;
    const global = position.current + baseWord;
    if (
      (windowInfo.upper !== null && global >= windowInfo.upper - 0.000001) ||
      (windowInfo.lower !== null && global < windowInfo.lower - 0.001)
    ) {
      shifting.current = true;
      const running = active.current;
      pause();
      onWindowShift(snapshot(), running);
      return true;
    }
    return false;
  }
  function measure() {
    if (!area.current || !article.current) return;
    const keep = position.current;
    const host = area.current;
    host.style.setProperty("--lead-space", `${host.clientHeight * 0.38}px`);
    host.style.setProperty("--tail-space", `${host.clientHeight * 0.7}px`);
    const bounds = host.getBoundingClientRect();
    const nodes = [...article.current.querySelectorAll("p[data-start]")];
    const layouts = [];
    let utfStart = 0,
      wi = 0;
    for (const p of nodes) {
      const node = p.firstChild;
      if (node)
        while (
          wi < words.length &&
          words[wi].start < utfStart + p.textContent.length
        ) {
          const w = words[wi];
          const range = document.createRange();
          range.setStart(node, w.start - utfStart);
          range.setEnd(node, w.end - utfStart);
          const rect = [...range.getClientRects()].at(-1);
          if (rect)
            layouts.push({
              ...w,
              y: rect.top + rect.height / 2 - bounds.top + host.scrollTop,
            });
          wi++;
        }
      utfStart += p.textContent.length + 2;
    }
    geometry.current = buildGeometry(
      layouts,
      parseFloat(getComputedStyle(article.current).lineHeight),
      prefsRef.current.punctuationDelay,
    );
    if (!measured.current) {
      if (Number.isInteger(draft.anchorOffset))
        position.current = Math.max(
          0,
          words.findIndex((w) => w.offset >= draft.anchorOffset),
        );
      else if (draft.wordPosition === undefined)
        position.current = (words.length * (draft.scroll || 0)) / 100;
      delete engine.current.draft.anchorOffset;
      measured.current = true;
    } else position.current = keep;
    beat.current = interpolate(
      geometry.current,
      position.current,
      "word",
      "beat",
    );
    renderPosition();
  }
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const current = engine.current;
    if (autoStart) {
      current.resume();
      onLaunched?.();
    }
    const capture = () => {
      const offsets = selectedOffsets(article.current, window.getSelection());
      if (offsets)
        setSelection({
          start: offsets.start + (operations.current.basePoint || 0),
          end: offsets.end + (operations.current.basePoint || 0),
        });
    };
    const hidden = () => {
      if (document.hidden) operations.current.pause();
    };
    const exit = () => {
      current.pause();
      operations.current.persist();
    };
    const fs = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("selectionchange", capture);
    document.addEventListener("visibilitychange", hidden);
    document.addEventListener("fullscreenchange", fs);
    window.addEventListener("pagehide", exit);
    const observer = new ResizeObserver(() => operations.current.measure());
    observer.observe(area.current);
    observer.observe(article.current);
    let stopped = false;
    document.fonts?.ready.then(() => {
      if (!stopped) operations.current.measure();
    });
    const interval = setInterval(() => {
      setSeconds(current.timer.seconds());
      operations.current.persist();
    }, 1000);
    let frame,
      last = null;
    const tick = (now) => {
      if (
        active.current &&
        measured.current &&
        prefsRef.current.readingMode === "auto"
      ) {
        const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
        beat.current = Math.min(
          geometry.current.at(-1)?.beat || 0,
          beat.current + (dt * prefsRef.current.scrollSpeed) / 60,
        );
        operations.current.renderPosition();
        if (
          !operations.current.maybeShift() &&
          position.current >= countRef.current
        )
          operations.current.pause();
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      document.body.style.overflow = previousOverflow;
      stopped = true;
      cancelAnimationFrame(frame);
      clearInterval(interval);
      observer.disconnect();
      current.pause();
      operations.current.persist();
      document.removeEventListener("selectionchange", capture);
      document.removeEventListener("visibilitychange", hidden);
      document.removeEventListener("fullscreenchange", fs);
      window.removeEventListener("pagehide", exit);
    };
  }, []);
  useLayoutEffect(() => {
    if (!windowInfo) return;
    shifting.current = false;
    position.current = draft.wordPosition || 0;
    measured.current = false;
    if (resetWindowRate)
      rateOrigin.current = {
        position: position.current + baseWord,
        seconds: engine.current.timer.seconds(),
      };
    measure();
    if (resumeWindow) {
      engine.current.resume();
      active.current = true;
      setPaused(false);
      onLaunched?.();
    }
  }, [windowVersion]);
  useEffect(() => {
    measure();
  }, [
    prefs.fontSize,
    prefs.lineHeight,
    prefs.textWidth,
    prefs.textAlign,
    prefs.paragraphSpacing,
    prefs.punctuationDelay,
    panel,
  ]);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (root.current.requestFullscreen)
        await root.current.requestFullscreen();
      else setError(t("fullscreenUnavailable"));
    } catch {
      setError(t("fullscreenUnavailable"));
    }
  }
  useEffect(() => {
    const key = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape" && document.fullscreenElement === root.current) {
        document.exitFullscreen().catch(() => {});
        setPanel(false);
        return;
      }
      if (
        e.target.closest(
          'input,select,textarea,[contenteditable="true"],dialog',
        )
      )
        return;
      if (document.querySelector("dialog[open]")) return;
      if (e.code === "Space") {
        if (e.repeat || e.target.closest("button,a")) return;
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        updateSettings({
          scrollSpeed: clampSpeed(
            prefs.scrollSpeed + (e.key === "ArrowUp" ? 10 : -10),
          ),
        });
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        seek(position.current + (e.key === "ArrowRight" ? 20 : -20));
      } else if (e.key === "Home") {
        e.preventDefault();
        if (onSeekGlobal) onSeekGlobal(0, snapshot(), active.current);
        else seek(0);
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "Escape") setPanel(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  function manualScroll() {
    if (
      !measured.current ||
      Math.abs(area.current.scrollTop - expectedScroll.current) < 1
    )
      return;
    const y = area.current.scrollTop + area.current.clientHeight * 0.38;
    beat.current = interpolate(geometry.current, y, "y", "beat");
    position.current = interpolate(geometry.current, y, "y", "word");
    expectedScroll.current = area.current.scrollTop;
    refreshGuide();
    maybeShift();
  }
  async function finish() {
    pause();
    setBusy(true);
    try {
      await onFinish({ ...snapshot(), stage: "quiz" });
    } finally {
      setBusy(false);
    }
  }
  function restart() {
    pause();
    engine.current.restart();
    setSeconds(0);
    if (onSeekGlobal) {
      onSeekGlobal(0, { ...snapshot(), wordPosition: 0 }, false);
    } else seek(0);
  }
  async function openNotes() {
    pause();
    setPanel(false);
    setNotes(true);
    if (onLoadWhole) {
      setNoteLoadError(false);
      try {
        setNoteText(await onLoadWhole());
      } catch {
        setNoteLoadError(true);
      }
    }
  }
  async function bookmark() {
    pause();
    try {
      const start = words[Math.min(read, words.length - 1)]?.offset || 0;
      const annotation = createAnnotation(text, {
        type: "bookmark",
        start,
        end: Math.min([...text.body].length, start + 80),
      });
      await onSaveAnnotation({
        ...annotation,
        start: annotation.start + basePoint,
        end: annotation.end + basePoint,
      });
      openNotes();
    } catch {
      setError(t("error"));
    }
  }
  const touchStart = useRef(null);
  const range = (key, min, max, step) => (
    <label className="prompter-range">
      <span>
        {t(key)} <output>{prefs[key]}</output>
      </span>
      <input
        type="range"
        aria-label={t(key)}
        min={min}
        max={max}
        step={step}
        value={prefs[key]}
        onChange={(e) => updateSettings({ [key]: Number(e.target.value) })}
      />
    </label>
  );
  operations.current = {
    measure,
    renderPosition,
    pause,
    persist,
    snapshot,
    maybeShift,
    basePoint,
  };
  return (
    <div
      ref={root}
      className={`reading-mode prompter reading-palette ${prefs.background} ${panel ? "settings-open" : ""} footer-${effectiveFooter} ${fullscreen && prefs.fullscreenHideHeader && !panel ? "header-hidden" : ""}`}
      onPointerMove={(e) => {
        if (
          e.pointerType !== "touch" &&
          !drag.current &&
          !guideDragging.current
        )
          wakeChrome();
      }}
      onTouchStart={() => {
        if (!guideDragging.current) wakeChrome();
      }}
      style={{
        "--footer-height": `${footerHeight(prefs.footerHeight, viewportHeight, effectiveFooter)}px`,
        "--footer-opacity": prefs.footerOpacity,
      }}
    >
      <header className="prompter-header">
        <Button
          variant="text"
          aria-label={t("back")}
          onClick={() => {
            pause();
            onBack(snapshot());
          }}
        >
          <ArrowLeft size={18} />
          <span>{t("back")}</span>
        </Button>
        <span className="prompter-brand">
          readspeed<span>.</span>
        </span>
        <div className="actions">
          <IconButton
            label={t("theme")}
            onClick={() => updateSettings({ theme: isDark ? "light" : "dark" })}
          >
            {isDark ? <Sun size={19} /> : <Moon size={19} />}
          </IconButton>
          <IconButton
            label={t(fullscreen ? "exitFullscreen" : "fullscreen")}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
          </IconButton>
          <IconButton
            label={t("readingTools")}
            aria-expanded={panel}
            onClick={() => setPanel(!panel)}
          >
            <Settings2 size={19} />
          </IconButton>
        </div>
      </header>
      <div className="prompter-workspace">
        <aside
          className="prompter-settings"
          aria-label={t("readingStyle")}
          hidden={!panel}
        >
          <div className="section-heading">
            <h2>{t("readingStyle")}</h2>
            <IconButton label={t("close")} onClick={() => setPanel(false)}>
              <X size={18} />
            </IconButton>
          </div>
          <p className="small" lang={text.language} dir="auto">
            {text.title}
          </p>
          {text.sections?.length > 0 && (
            <Select
              label={t(text.sourceFormat === "epub" ? "chapter" : "page")}
              value={
                [...text.sections]
                  .reverse()
                  .find(
                    (s) =>
                      s.start <=
                      (words[Math.min(read, words.length - 1)]?.offset || 0) +
                        basePoint,
                  )?.start ?? 0
              }
              onChange={(e) =>
                onSeekOffset
                  ? jumpOffset(Number(e.target.value))
                  : seek(
                      Math.max(
                        0,
                        words.findIndex(
                          (w) => w.offset >= Number(e.target.value),
                        ),
                      ),
                    )
              }
            >
              {text.sections.map((s) => (
                <option key={s.start} value={s.start}>
                  {s.page ?? s.title}
                </option>
              ))}
            </Select>
          )}
          <Select
            label={t("readingMode")}
            value={prefs.readingMode}
            onChange={(e) => updateSettings({ readingMode: e.target.value })}
          >
            <option value="auto">{t("autoScroll")}</option>
            <option value="standard">{t("standardReading")}</option>
          </Select>
          <Select
            label={t("footerMode")}
            value={prefs.footerMode}
            onChange={(e) => changeFooterMode(e.target.value)}
          >
            {footerModes.map((m) => (
              <option key={m} value={m}>
                {t("footer" + m)}
              </option>
            ))}
          </Select>
          <fieldset className="guide-settings">
            <legend>{t("readingGuide")}</legend>
            <label className="prompter-check">
              <input
                type="checkbox"
                checked={prefs.guideVisible}
                onChange={(e) =>
                  updateSettings({ guideVisible: e.target.checked })
                }
              />
              {t("guideVisible")}
            </label>
            <label className="prompter-check">
              <input
                type="checkbox"
                checked={prefs.guideDraggable}
                onChange={(e) =>
                  updateSettings({ guideDraggable: e.target.checked })
                }
              />
              {t("guideDraggable")}
            </label>
            {range("guidePosition", 0, 100, 1)}
            <Button
              variant="secondary"
              onClick={() => {
                previewGuide(50);
                updateSettings({ guidePosition: 50 });
              }}
            >
              {t("guideReset")}
            </Button>
            {range("guideOpacity", 0.1, 1, 0.05)}
            {range("guideThickness", 1, 6, 1)}
            <Select
              label={t("textDisplay")}
              value={prefs.textDisplay}
              onChange={(e) => updateSettings({ textDisplay: e.target.value })}
            >
              <option value="normal">{t("showAllText")}</option>
              <option value="maskBelow">{t("hideTextBelowGuide")}</option>
            </Select>
            {prefs.textDisplay === "maskBelow" && (
              <>
                <Select
                  label={t("maskStyle")}
                  value={prefs.maskStyle}
                  onChange={(e) =>
                    updateSettings({ maskStyle: e.target.value })
                  }
                >
                  <option value="hard">{t("hardMask")}</option>
                  <option value="gradient">{t("gradientMask")}</option>
                </Select>
                {prefs.maskStyle === "gradient" &&
                  range("maskTransitionHeight", 0, 200, 1)}
                {range("maskOpacity", 0, 1, 0.05)}
                <p className="small">{t("maskOpacityHint")}</p>
              </>
            )}
          </fieldset>
          {range("footerOpacity", 0.35, 1, 0.05)}
          <label className="prompter-check">
            <input
              type="checkbox"
              checked={prefs.footerAutoHide}
              onChange={(e) =>
                updateSettings({ footerAutoHide: e.target.checked })
              }
            />
            {t("footerAutoHide")}
          </label>
          <label className="prompter-check">
            <input
              type="checkbox"
              checked={prefs.fullscreenHideHeader}
              onChange={(e) =>
                updateSettings({ fullscreenHideHeader: e.target.checked })
              }
            />
            {t("fullscreenHideHeader")}
          </label>
          {range("fontSize", 16, 64, 1)}
          {range("lineHeight", 1.2, 2.5, 0.1)}
          {range("textWidth", 320, 1000, 20)}
          {range("paragraphSpacing", 0.5, 3, 0.25)}
          {range("punctuationDelay", 0, 2, 0.1)}
          <Select
            label={t("textAlign")}
            value={prefs.textAlign}
            onChange={(e) => updateSettings({ textAlign: e.target.value })}
          >
            {["start", "center", "justify"].map((k) => (
              <option key={k} value={k}>
                {t(k === "start" ? "alignStart" : k)}
              </option>
            ))}
          </Select>
          <label className="prompter-check">
            <input
              type="checkbox"
              checked={prefs.mirror}
              onChange={(e) => updateSettings({ mirror: e.target.checked })}
            />
            {t("mirror")}
          </label>
          <Appearance settings={prefs} updateSettings={updateSettings} t={t} />
          <div className="prompter-note-actions">
            <Button variant="secondary" onClick={openNotes}>
              {t("savedPassages")} (
              {annotations.filter((a) => a.textId === text.id).length})
            </Button>
            <Button variant="text" onClick={bookmark}>
              {t("bookmarkHere")}
            </Button>
            <Button variant="text" disabled={!selection} onClick={openNotes}>
              {t("saveSelection")}
            </Button>
          </div>
          <p className="small">{t("keyboardHelp")}</p>
        </aside>
        <main className="prompter-stage" aria-label={t("readingArea")}>
          <div className="prompter-caption">
            <span lang={text.language} dir="auto">
              {text.title}
            </span>
            <span>
              {text.sourceFormat === "pdf" && text.sections?.length
                ? `${t("page")} ${[...text.sections].reverse().find((s) => s.start <= (words[Math.min(read, words.length - 1)]?.offset || 0) + basePoint)?.page || 1} · `
                : ""}
              {paused
                ? t("paused")
                : t(
                    prefs.readingMode === "auto"
                      ? "autoScroll"
                      : "standardReading",
                  )}
            </span>
          </div>
          <div className="prompter-reading-surface">
            <ReadingGuide
              position={prefs.guidePosition}
              visible={prefs.guideVisible}
              draggable={prefs.guideDraggable}
              opacity={prefs.guideOpacity}
              thickness={prefs.guideThickness}
              onPreview={previewGuide}
              onCommit={(value) => updateSettings({ guidePosition: value })}
              onDragActivity={guideActivity}
              t={t}
            />
            <div
              ref={area}
              className="prompter-viewport"
              style={{
                "--mask-guide-position": `${prefs.guidePosition}%`,
                "--mask-guide-thickness": `${prefs.guideThickness}px`,
                ...readingMaskStyle(prefs),
              }}
              tabIndex={0}
              onScroll={manualScroll}
              onTouchStart={(e) => {
                touchStart.current = [
                  e.touches[0].clientX,
                  e.touches[0].clientY,
                ];
              }}
              onTouchEnd={(e) => {
                const a = touchStart.current,
                  b = e.changedTouches[0];
                if (
                  a &&
                  a[1] - b.clientY > 70 &&
                  Math.abs(a[0] - b.clientX) < 50 &&
                  a[1] > area.current.getBoundingClientRect().bottom - 90
                )
                  setPanel(true);
              }}
            >
              <article
                ref={article}
                className={`reading-text prompter-text ${prefs.mirror ? "mirrored" : ""}`}
                dir={text.language === "ar" ? "rtl" : "ltr"}
                lang={text.language}
                style={{
                  fontSize: prefs.fontSize,
                  lineHeight: prefs.lineHeight,
                  maxWidth: prefs.textWidth,
                  textAlign: prefs.textAlign,
                  "--paragraph-spacing": `${prefs.paragraphSpacing}em`,
                }}
              >
                {paragraphs.map((p, i) => (
                  <p key={i} data-start={p.start} data-end={p.end}>
                    {p.body}
                  </p>
                ))}
              </article>
            </div>
          </div>
        </main>
      </div>
      {(effectiveFooter === "hidden" ||
        (fullscreen && prefs.fullscreenHideHeader)) && (
        <Button
          className="chrome-restore"
          variant="secondary"
          onClick={() => {
            setChromeHidden(false);
            setPanel(true);
            if (prefs.footerMode === "hidden") changeFooterMode("compact");
          }}
        >
          {t("showControls")}
        </Button>
      )}
      <footer
        className="prompter-controls"
        onPointerEnter={() => clearTimeout(hideTimer.current)}
      >
        <div
          className="footer-resizer"
          role="separator"
          aria-label={t("footerResize")}
          aria-orientation="horizontal"
          tabIndex={0}
          aria-valuemin={Math.round(
            footerBounds(viewportHeight, effectiveFooter).min,
          )}
          aria-valuemax={Math.round(
            footerBounds(viewportHeight, effectiveFooter).max,
          )}
          aria-valuenow={Math.round(
            footerHeight(prefs.footerHeight, viewportHeight, effectiveFooter),
          )}
          onKeyDown={(e) => {
            if (["ArrowUp", "ArrowDown"].includes(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              updateSettings({
                footerHeight: footerHeight(
                  footerHeight(
                    prefs.footerHeight,
                    viewportHeight,
                    effectiveFooter,
                  ) + (e.key === "ArrowUp" ? 16 : -16),
                  viewportHeight,
                  effectiveFooter,
                ),
              });
            }
          }}
          onPointerDown={(e) => {
            clearTimeout(hideTimer.current);
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              y: e.clientY,
              height: footerHeight(
                prefs.footerHeight,
                viewportHeight,
                effectiveFooter,
              ),
            };
          }}
          onPointerMove={(e) => {
            if (drag.current) {
              e.preventDefault();
              e.stopPropagation();
              updateSettings({
                footerHeight: footerHeight(
                  drag.current.height + drag.current.y - e.clientY,
                  viewportHeight,
                  effectiveFooter,
                ),
              });
            }
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          <span />
        </div>
        <div className="footer-mode-actions">
          {["expanded", "compact", "hidden"].map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={prefs.footerMode === m}
              onClick={() => changeFooterMode(m)}
            >
              {t("footer" + m)}
            </button>
          ))}
        </div>
        <ProgressBar value={percent} label={t("positionProgress")} />
        <div className="prompter-control-inner">
          <div className="prompter-transport">
            <IconButton label={t("restart")} onClick={restart}>
              <RotateCcw size={19} />
            </IconButton>
            <IconButton
              label={t("previous")}
              onClick={() => seek(position.current - 20)}
            >
              <SkipBack size={19} />
            </IconButton>
            <Button
              aria-label={t(paused ? "resume" : "pause")}
              variant="secondary"
              className="prompter-play"
              onClick={toggle}
            >
              {paused ? <Play size={21} /> : <Pause size={21} />}
              <span>{t(paused ? "resume" : "pause")}</span>
            </Button>
            <IconButton
              label={t("next")}
              onClick={() => seek(position.current + 20)}
            >
              <SkipForward size={19} />
            </IconButton>
            <Button
              variant="secondary"
              className="prompter-finish"
              aria-label={t("finish")}
              disabled={seconds <= 0 || busy}
              onClick={finish}
            >
              <Check size={19} />
              <span>{t("finish")}</span>
            </Button>
          </div>
          <label className="prompter-speed">
            <span>
              {t("targetWpm")} <output>{prefs.scrollSpeed}</output>
            </span>
            <input
              type="range"
              aria-label={t("targetWpm")}
              min="50"
              max="1000"
              step="10"
              value={prefs.scrollSpeed}
              onChange={(e) =>
                updateSettings({ scrollSpeed: clampSpeed(e.target.value) })
              }
            />
          </label>
          <div className="prompter-metrics">
            <span>
              {t("elapsed")} <b>{duration(seconds)}</b>
            </span>
            <span>
              {t("readWords")}{" "}
              <b>
                {globalRead} / {totalWords}
              </b>
            </span>
            <span>
              {t("remainingWords")}{" "}
              <b>{Math.max(0, totalWords - globalRead)}</b>
            </span>
            <span>
              {t("actualWpm")}{" "}
              <b>
                {paceSeconds >= 1
                  ? Math.max(
                      0,
                      Math.round(
                        ((position.current +
                          baseWord -
                          rateOrigin.current.position) *
                          60) /
                          paceSeconds,
                      ),
                    )
                  : "—"}
              </b>
            </span>
            <span>
              {t("positionProgress")} <b>{Math.round(percent)}%</b>
            </span>
          </div>
          <p className="prompter-disclaimer">{t("positionDisclaimer")}</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </footer>
      {notes && (
        <Modal
          title={t("savedPassages")}
          closeLabel={t("close")}
          onClose={() => {
            setNotes(false);
            setSelection(null);
          }}
        >
          {onLoadWhole && !noteText ? (
            noteLoadError ? (
              <>
                <p role="alert">{t("memoryCapacity")}</p>
                <Button onClick={openNotes}>{t("retry")}</Button>
              </>
            ) : (
              <p>{t("loading")}</p>
            )
          ) : (
            <Annotations
              text={noteText || text}
              annotations={annotations}
              t={t}
              onSave={async (value) => {
                await onSaveAnnotation(value);
                setSelection(null);
              }}
              onDelete={onDeleteAnnotation}
              selection={selection}
              onJump={(offset) => {
                if (onSeekOffset) onSeekOffset(offset, snapshot(), false);
                else
                  seek(
                    Math.max(
                      0,
                      words.findIndex((w) => w.offset >= offset),
                    ),
                  );
                setNotes(false);
                setSelection(null);
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
