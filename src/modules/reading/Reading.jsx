import { formatNumber } from "../../services/localization";
import {
  resolveSurface,
  surfaceStyle,
  pickSurface,
} from "../../core/readingSurface";
import ReadingSurfaceControls from "./ReadingSurfaceControls";
import {
  hasBlockNavigation,
  navigationTarget,
} from "../../core/blockNavigation";
import BlockNavigation from "./BlockNavigation";
import { effectivePresentation } from "../../core/presentation";
import PresentationControls from "./PresentationControls";
import BookView from "./BookView";
import FocusView from "./FocusView";
import { readingProgress } from "../../core/progress";
import { arabicProjection } from "../../core/arabic";
import BlockControls from "./BlockControls";
import BlockDisplay from "./BlockDisplay";
import {
  makeBlocks,
  blockAt,
  blockTarget,
  advanceBlocks,
  isDiscrete,
  movingWindowStyle,
} from "../../core/blocks";
import { readingMaskStyle } from "../../core/readingMask";
import ReadingGuide from "./ReadingGuide";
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
  clampSpeed,
  readingDefaults,
  pickReadingPreferences,
} from "../../core/prompter";

export default function Reading({
  text,
  draft,
  settings,
  updateSettings: updateGlobalSettings,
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
  windowBlockEdge = null,
  resumeWindow = false,
  resetWindowRate = false,
  onWindowShift,
  onSeekGlobal,
  onSeekOffset,
  onLoadWhole,
}) {
  const [documentPrefs, setDocumentPrefs] = useState(() => {
    const saved = pickReadingPreferences(draft.readingPreferences || {});
    if (
      saved.blockWindowLines === undefined &&
      saved.blockWindowHeight !== undefined
    )
      saved.blockWindowLines = Math.max(
        1,
        Math.min(
          30,
          Math.round(
            saved.blockWindowHeight /
              ((saved.fontSize || settings.fontSize || 20) *
                (saved.lineHeight || settings.lineHeight || 1.9)),
          ),
        ),
      );
    return saved;
  });
  const prefs = { ...readingDefaults, ...settings, ...documentPrefs };
  const surfacePrefs = resolveSurface(settings, documentPrefs);
  const blockNavigation = hasBlockNavigation(prefs);
  const discrete = isDiscrete(prefs);
  const view = effectivePresentation(prefs);
  const bookNavigation = useRef(null);
  const blocksRef = useRef([]),
    blockWait = useRef(draft.blockWait || 0);
  const [blocks, setBlocks] = useState([]),
    [blockIndex, setBlockIndex] = useState(0);
  function updateSettings(patch) {
    if (patch.readingMode || patch.blockVariant) {
      pause();
      blockWait.current = 0;
    }
    setDocumentPrefs((previous) => ({
      ...previous,
      ...pickReadingPreferences(patch),
    }));
    if (patch.theme !== undefined)
      return updateGlobalSettings({ theme: patch.theme });
  }
  useEffect(() => {
    persist();
  }, [documentPrefs]);
  const guideDragging = useRef(false);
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
  const presentation = useMemo(
    () =>
      paragraphs.map((p) =>
        arabicProjection(p.body, text.language, prefs.arabicHarakat),
      ),
    [paragraphs, text.language, prefs.arabicHarakat],
  );
  const geometry = useRef([]),
    position = useRef(
      readingProgress(draft.wordPosition ?? 0, words.length).wordPosition,
    ),
    beat = useRef(0),
    expectedScroll = useRef(0),
    measured = useRef(false);
  const pendingPlay = useRef(autoStart),
    fontsReady = useRef(false);
  const [ready, setReady] = useState(false);
  const active = useRef(false),
    prefsRef = useRef(prefs),
    callbacks = useRef({ onSave });
  prefsRef.current = prefs;
  callbacks.current = { onSave };
  const [paused, setPaused] = useState(true),
    [seconds, setSeconds] = useState((draft.elapsed || 0) / 1000),
    [read, setRead] = useState(Math.floor(position.current));
  const [panel, setPanel] = useState(false),
    [fullscreen, setFullscreen] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selection, setSelection] = useState(null),
    [notes, setNotes] = useState(false);
  function ratePosition() {
    return position.current + baseWord;
  }
  const rateOrigin = useRef({
    position: ratePosition(),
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
    globalRead = readingProgress(
      read,
      windowInfo?.totalWords || words.length,
      baseWord,
    ).read;
  const percent = readingProgress(
    position.current,
    totalWords,
    baseWord,
  ).percent;
  function snapshot() {
    return {
      ...engine.current.snapshot(),
      readingPreferences: pickReadingPreferences(prefsRef.current),
      blockWait: blockWait.current,
      blockTailBeat: 0,
      blockPosition: {
        index: blockAt(blocksRef.current, position.current),
        startWord:
          baseWord +
          (blocksRef.current[blockAt(blocksRef.current, position.current)]
            ?.start || 0),
      },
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
    if (pendingPlay.current) onLaunched?.();
    pendingPlay.current = false;
    engine.current.pause();
    active.current = false;
    setPaused(true);
    setSeconds(engine.current.timer.seconds());
    persist();
  }
  function refreshProgress() {
    if (!area.current || !measured.current) return;
    setRead(readingProgress(position.current, words.length).read);
    if (isDiscrete(prefsRef.current))
      setBlockIndex(blockAt(blocksRef.current, position.current));
  }
  function startWhenReady() {
    if (!pendingPlay.current || !measured.current || !fontsReady.current)
      return;
    pendingPlay.current = false;
    engine.current.resume();
    active.current = true;
    setPaused(false);
    onLaunched?.();
  }
  function previewGuide(value) {
    area.current?.style.setProperty("--mask-guide-position", `${value}%`);
  }
  function guideActivity(dragging) {
    guideDragging.current = dragging;
    clearTimeout(hideTimer.current);
    if (!dragging && active.current && prefs.footerAutoHide && !panel && !notes)
      hideTimer.current = setTimeout(() => setChromeHidden(true), 3000);
  }
  function renderPosition() {
    if (isDiscrete(prefsRef.current)) {
      refreshProgress();
      return;
    }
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
    refreshProgress();
  }
  function seek(value, keepRate = false) {
    blockWait.current = 0;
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
    if (!keepRate)
      rateOrigin.current = {
        position: ratePosition(),
        seconds: engine.current.timer.seconds(),
      };
    if (!isDiscrete(prefsRef.current) || !maybeShift()) persist();
  }
  function seekPresentation(value) {
    if (onSeekGlobal && (value < 0 || value > words.length)) {
      const running = active.current;
      pause();
      onSeekGlobal(
        Math.max(
          0,
          Math.min(
            totalWords,
            value < 0 ? baseWord - 1 : baseWord + words.length,
          ),
        ),
        snapshot(),
        running,
      );
      return;
    }
    seek(value);
  }
  function navigateBlock(action) {
    const list = blocksRef.current;
    if (!list.length) return;
    const index = blockAt(list, position.current);
    let globalTarget = null;
    if (action === "first" && baseWord > 0) globalTarget = 0;
    else if (action === "last" && baseWord + words.length < totalWords)
      globalTarget = totalWords - 1;
    else if (action === "previous" && index === 0 && baseWord > 0)
      globalTarget = baseWord - 1;
    else if (
      action === "next" &&
      index === list.length - 1 &&
      baseWord + words.length < totalWords
    )
      globalTarget = baseWord + words.length;
    if (globalTarget !== null && onSeekGlobal) {
      const running = active.current;
      pause();
      onSeekGlobal(globalTarget, snapshot(), running, "blockStart");
      return;
    }
    seek(navigationTarget(list, position.current, action));
  }
  function stepBlock(direction) {
    if (hasBlockNavigation(prefsRef.current)) {
      navigateBlock(direction > 0 ? "next" : "previous");
      return;
    }
    if (effectivePresentation(prefsRef.current) === "book") {
      bookNavigation.current?.(direction);
      return;
    }
    if (!isDiscrete(prefsRef.current)) {
      seek(position.current + direction * 20);
      return;
    }
    const target = blockTarget(
      blocksRef.current,
      position.current,
      direction,
      baseWord,
    );
    if (direction < 0 && target < 0 && baseWord > 0 && onSeekGlobal) {
      const running = active.current;
      pause();
      onSeekGlobal(Math.max(0, baseWord - 1), snapshot(), running);
    } else seek(target, direction > 0);
  }
  function advanceDiscrete(dt) {
    const next = advanceBlocks(
      position.current,
      blockWait.current,
      dt,
      words,
      blocksRef.current,
      prefsRef.current,
    );
    position.current = next.position;
    blockWait.current = next.wait;
    refreshProgress();
    if (!maybeShift() && position.current >= words.length) pause();
  }
  function toggle() {
    if (active.current) pause();
    else {
      if (position.current >= words.length) {
        if (onSeekGlobal && baseWord > 0) {
          onSeekGlobal(0, snapshot(), true);
          return;
        }
        seek(0);
      }
      if (!measured.current || !fontsReady.current) {
        pendingPlay.current = true;
        return;
      }
      rateOrigin.current = {
        position: ratePosition(),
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
    let wi = 0;
    for (const [pi, p] of nodes.entries()) {
      const utfStart = paragraphs[pi].utfStart;
      const node = p.firstChild;
      if (node)
        while (
          wi < words.length &&
          words[wi].start < utfStart + paragraphs[pi].body.length
        ) {
          const w = words[wi];
          const range = document.createRange();
          range.setStart(node, presentation[pi].toDisplay(w.start - utfStart));
          range.setEnd(node, presentation[pi].toDisplay(w.end - utfStart));
          const rect = [...range.getClientRects()].at(-1);
          if (rect)
            layouts.push({
              ...w,
              y: rect.top + rect.height / 2 - bounds.top + host.scrollTop,
            });
          wi++;
        }
    }
    if (layouts.length !== words.length || host.clientHeight <= 0) return;
    const displayBlocks = makeBlocks(
      words,
      paragraphs,
      layouts,
      prefsRef.current,
      host.clientHeight,
      parseFloat(getComputedStyle(article.current).lineHeight),
      baseWord,
    );
    blocksRef.current = displayBlocks;
    setBlocks(displayBlocks);
    setBlockIndex(blockAt(displayBlocks, position.current));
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
      if (
        windowBlockEdge === "blockStart" &&
        hasBlockNavigation(prefsRef.current)
      )
        position.current =
          displayBlocks[blockAt(displayBlocks, position.current)]?.start || 0;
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
    setReady(fontsReady.current);
    startWhenReady();
  }
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const current = engine.current;
    const capture = () => {
      const offsets = operations.current.selectionOffsets();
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
    (document.fonts?.ready || Promise.resolve()).then(() => {
      if (!stopped) {
        fontsReady.current = true;
        operations.current.measure();
      }
    });
    const interval = setInterval(() => {
      setSeconds(current.timer.seconds());
      operations.current.persist();
    }, 1000);
    let frame,
      last = null;
    const tick = (now) => {
      if (active.current && measured.current && isDiscrete(prefsRef.current)) {
        const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
        operations.current.advanceDiscrete(dt);
      } else if (
        active.current &&
        measured.current &&
        ["auto", "guided", "block"].includes(prefsRef.current.readingMode)
      ) {
        const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
        beat.current = Math.min(
          geometry.current.at(-1)?.beat || 0,
          beat.current + (dt * prefsRef.current.scrollSpeed) / 60,
        );
        operations.current.renderPosition();
        if (
          !operations.current.maybeShift() &&
          operations.current.atPlaybackEnd()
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
        position: ratePosition(),
        seconds: engine.current.timer.seconds(),
      };
    pendingPlay.current = resumeWindow;
    measure();
    if (windowBlockEdge === "blockStart" && measured.current) persist();
  }, [windowVersion]);
  useEffect(() => {
    measure();
  }, [
    prefs.arabicHarakat,
    prefs.readingMode,
    prefs.blockVariant,
    prefs.blockLines,
    prefs.blockGroupSize,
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
      else setError("fullscreenUnavailable");
    } catch {
      setError("fullscreenUnavailable");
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
        stepBlock(e.key === "ArrowRight" ? 1 : -1);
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
    if (effectivePresentation(prefsRef.current) !== "continuous") return;
    if (isDiscrete(prefsRef.current)) return;
    if (
      !measured.current ||
      Math.abs(area.current.scrollTop - expectedScroll.current) < 1
    )
      return;
    const y = area.current.scrollTop + area.current.clientHeight * 0.38;
    beat.current = interpolate(geometry.current, y, "y", "beat");
    position.current = interpolate(geometry.current, y, "y", "word");
    expectedScroll.current = area.current.scrollTop;
    refreshProgress();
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
      setError("error");
    }
  }
  const touchStart = useRef(null);
  const range = (key, min, max, step) => (
    <label className="prompter-range">
      <span>
        {t(key)} <output>{formatNumber(prefs[key], t)}</output>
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
    advanceDiscrete,
    atPlaybackEnd: () => position.current >= countRef.current,
    selectionOffsets: () =>
      selectedOffsets(article.current, window.getSelection(), (p, offset) => {
        const pi = Number(p.dataset.paragraph);
        return [
          ...paragraphs[pi].body.slice(0, presentation[pi].toSource(offset)),
        ].length;
      }),
    basePoint,
  };
  return (
    <div
      ref={root}
      className={`reading-mode prompter ${!ready ? "reading-initializing" : ""} ${discrete ? "discrete-reading" : ""} reading-palette ${prefs.background} ${panel ? "settings-open" : ""} footer-${effectiveFooter} ${fullscreen && prefs.fullscreenHideHeader && !panel ? "header-hidden" : ""}`}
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
          <ArrowLeft className="directional-icon" size={18} />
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
                  {s.page !== undefined ? formatNumber(s.page, t) : s.title}
                </option>
              ))}
            </Select>
          )}
          {text.language === "ar" && (
            <Select
              label={t("arabicDisplay")}
              value={prefs.arabicHarakat}
              onChange={(e) =>
                updateSettings({ arabicHarakat: e.target.value })
              }
            >
              <option value="with">{t("withHarakat")}</option>
              <option value="without">{t("withoutHarakat")}</option>
            </Select>
          )}
          <Select
            label={t("readingMode")}
            value={prefs.readingMode}
            onChange={(e) => updateSettings({ readingMode: e.target.value })}
          >
            <option value="auto">{t("autoScroll")}</option>
            <option value="standard">{t("standardReading")}</option>
            <option value="guided">{t("guidedTeleprompter")}</option>
            <option value="rsvp">{t("rsvp")}</option>
            <option value="block">{t("blockReading")}</option>
          </Select>
          <PresentationControls
            prefs={prefs}
            updateSettings={updateSettings}
            t={t}
          />
          {prefs.readingMode === "block" && (
            <BlockControls
              prefs={prefs}
              updateSettings={updateSettings}
              t={t}
            />
          )}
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
          {!discrete && (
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
              {!(
                prefs.readingMode === "block" && prefs.blockVariant === "D"
              ) && (
                <>
                  <Select
                    label={t("textDisplay")}
                    value={prefs.textDisplay}
                    onChange={(e) =>
                      updateSettings({ textDisplay: e.target.value })
                    }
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
                </>
              )}
            </fieldset>
          )}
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
          {(!discrete ||
            (prefs.readingMode === "block" && prefs.blockVariant !== "E")) &&
            range("paragraphSpacing", 0.5, 3, 0.25)}
          {range("punctuationDelay", 0, 2, 0.1)}
          {(!discrete ||
            (prefs.readingMode === "block" && prefs.blockVariant !== "E")) && (
            <>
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
            </>
          )}
          <label className="prompter-check">
            <input
              type="checkbox"
              checked={prefs.mirror}
              onChange={(e) => updateSettings({ mirror: e.target.checked })}
            />
            {t("mirror")}
          </label>
          <Appearance settings={prefs} updateSettings={updateSettings} t={t} />
          <ReadingSurfaceControls
            settings={surfacePrefs}
            documentOverride={documentPrefs.surfaceOverride === true}
            onOverrideChange={(surfaceOverride) =>
              updateSettings({
                surfaceOverride,
                ...(surfaceOverride ? pickSurface(surfacePrefs) : {}),
              })
            }
            updateSettings={(patch) =>
              updateSettings({ ...patch, surfaceOverride: true })
            }
            onSaveDefault={() =>
              updateGlobalSettings(pickSurface(surfacePrefs))
            }
            t={t}
          />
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
        <main
          className="prompter-stage independent-reading-surface"
          style={surfaceStyle(surfacePrefs)}
          aria-label={t("readingArea")}
        >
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
                    prefs.readingMode === "block"
                      ? "blockReading"
                      : prefs.readingMode === "rsvp"
                        ? "rsvp"
                        : prefs.readingMode === "guided"
                          ? "guidedTeleprompter"
                          : prefs.readingMode === "auto"
                            ? "autoScroll"
                            : "standardReading",
                  )}
            </span>
          </div>
          <div
            className={`prompter-reading-surface ${blockNavigation ? "has-block-navigation" : ""}`}
            aria-busy={!ready}
          >
            {!ready && (
              <div className="reading-loading" role="status">
                {t("loading")}
              </div>
            )}
            <ReadingGuide
              position={prefs.guidePosition}
              visible={view === "continuous" && !discrete && prefs.guideVisible}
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
              className={`prompter-viewport ${view !== "continuous" ? "presentation-source" : ""} ${prefs.readingMode === "block" && prefs.blockVariant === "D" ? "focus-window-reading" : ""}`}
              style={{
                "--mask-guide-position": `${prefs.guidePosition}%`,
                "--mask-guide-thickness": `${prefs.guideThickness}px`,
                "--focus-window-height": `${prefs.blockWindowLines === undefined ? prefs.blockWindowHeight : prefs.blockWindowLines * prefs.fontSize * prefs.lineHeight}px`,
                ...(prefs.readingMode === "block" && prefs.blockVariant === "D"
                  ? movingWindowStyle(prefs)
                  : readingMaskStyle(prefs)),
              }}
              tabIndex={discrete || view !== "continuous" ? -1 : 0}
              aria-hidden={discrete || view !== "continuous" || undefined}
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
                  <p
                    key={i}
                    data-paragraph={i}
                    data-start={p.start}
                    data-end={p.end}
                  >
                    {presentation[i].text}
                  </p>
                ))}
              </article>
            </div>
            {view === "book" && (
              <BookView
                body={text.body}
                words={words}
                position={read}
                prefs={prefs}
                language={text.language}
                onSeek={seekPresentation}
                t={t}
                baseWord={baseWord}
                totalWords={totalWords}
                navigation={bookNavigation}
              />
            )}
            {view === "focus" && (
              <FocusView
                body={text.body}
                words={words}
                position={read}
                prefs={prefs}
                language={text.language}
                onSeek={seekPresentation}
                t={t}
                baseWord={baseWord}
                totalWords={totalWords}
              />
            )}
            {discrete && (
              <BlockDisplay
                body={text.body}
                words={words}
                blocks={blocks}
                index={blockIndex}
                prefs={prefs}
                t={t}
                language={text.language}
                baseWord={baseWord}
                readPosition={read}
                running={!paused}
                sections={text.sections || []}
                basePoint={basePoint}
                onNavigate={navigateBlock}
              />
            )}
            {blockNavigation && (
              <BlockNavigation
                variant={prefs.blockVariant}
                index={blockIndex}
                total={blocks.length}
                percent={percent}
                previous={blocks.length > 0 && (blockIndex > 0 || baseWord > 0)}
                next={
                  blocks.length > 0 &&
                  (blockIndex < blocks.length - 1 ||
                    baseWord + words.length < totalWords)
                }
                navigate={navigateBlock}
                t={t}
                windowed={baseWord > 0 || totalWords > words.length}
              />
            )}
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
              label={t(discrete ? "previousBlock" : "previous")}
              disabled={blockNavigation && blockIndex === 0 && baseWord === 0}
              onClick={() => stepBlock(-1)}
            >
              <SkipBack className="directional-icon" size={19} />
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
              label={t(discrete ? "nextBlock" : "next")}
              disabled={
                blockNavigation &&
                blockIndex >= blocks.length - 1 &&
                baseWord + words.length >= totalWords
              }
              onClick={() => stepBlock(1)}
            >
              <SkipForward className="directional-icon" size={19} />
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
              {t("targetWpm")}{" "}
              <output>{formatNumber(prefs.scrollSpeed, t)}</output>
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
                {formatNumber(globalRead, t)} / {formatNumber(totalWords, t)}
              </b>
            </span>
            <span>
              {t("remainingWords")}{" "}
              <b>{formatNumber(Math.max(0, totalWords - globalRead), t)}</b>
            </span>
            <span>
              {t("actualWpm")}{" "}
              <b>
                {paceSeconds >= 1
                  ? Math.max(
                      0,
                      Math.round(
                        ((ratePosition() - rateOrigin.current.position) * 60) /
                          paceSeconds,
                      ),
                    )
                  : "—"}
              </b>
            </span>
            <span>
              {t("positionProgress")}{" "}
              <b>{formatNumber(Math.round(percent), t)}%</b>
            </span>
          </div>
          <p className="prompter-disclaimer">
            {t(discrete ? "blockDisclaimer" : "positionDisclaimer")}
          </p>
          {error && (
            <p className="form-error" role="alert">
              {t(error)}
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
