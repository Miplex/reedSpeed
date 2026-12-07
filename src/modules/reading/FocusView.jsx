import FocusWordHighlight from "./FocusWordHighlight";
import { formatNumber } from "../../services/localization";
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { arabicProjection } from "../../core/arabic";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import { focusLines, pageAt, viewFonts } from "../../core/presentation";
import { Button } from "../../components/ui";
import "./presentation.css";
export default function FocusView({
  body,
  words,
  position,
  prefs,
  language,
  onSeek,
  t,
  baseWord = 0,
  totalWords = words.length,
  smoothScroll = false,
}) {
  const lines = useMemo(
    () => focusLines(body, words, prefs.focusWords),
    [body, words, prefs.focusWords],
  );
  const index = pageAt(lines, position),
    viewport = useRef(null),
    textHost = useRef(null),
    active = useRef(null);
  const expected = useRef(0);
  const alignedIndex = useRef(null);
  const programmaticScroll = useRef(false);
  function manualScrollIntent() {
    if (programmaticScroll.current && viewport.current) {
      viewport.current.scrollTop = viewport.current.scrollTop;
      programmaticScroll.current = false;
    }
  }
  const [height, setHeight] = useState(400);
  useLayoutEffect(() => {
    const node = viewport.current;
    const animate =
      smoothScroll &&
      alignedIndex.current !== null &&
      alignedIndex.current !== index &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    alignedIndex.current = index;
    const align = () => {
      const h = node.clientHeight;
      setHeight(h);
      if (active.current) {
        expected.current = Math.max(
          0,
          active.current.offsetTop +
            active.current.offsetHeight / 2 -
            (h * prefs.focusPosition) / 100,
        );
        if (
          animate &&
          node.scrollTo &&
          Math.abs(node.scrollTop - expected.current) >= 2
        ) {
          programmaticScroll.current = true;
          node.scrollTo({ top: expected.current, behavior: "smooth" });
        } else {
          programmaticScroll.current = false;
          node.scrollTop = expected.current;
        }
      }
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(node);
    if (active.current) observer.observe(active.current);
    let disposed = false;
    const fontAlign = () => {
      if (!disposed) align();
    };
    (document.fonts?.ready || Promise.resolve()).then(fontAlign);
    document.fonts?.addEventListener?.("loadingdone", fontAlign);
    return () => {
      disposed = true;
      observer.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", fontAlign);
    };
  }, [
    index,
    smoothScroll,
    lines,
    height,
    prefs.focusPosition,
    prefs.fontSize,
    prefs.lineHeight,
    prefs.viewFont,
    prefs.viewMargin,
    prefs.textWidth,
  ]);
  // Keep a bounded context around the shared word index for large documents.
  const start = Math.max(0, index - 30),
    end = Math.min(lines.length, index + 31);
  const display = (value) =>
    arabicProjection(value, language, prefs.arabicHarakat).text;
  return (
    <section
      className="focus-view presentation-view"
      aria-label={t("presentationfocus")}
    >
      <div
        className="focus-frame"
        dir={language === "ar" ? "rtl" : "ltr"}
        style={{
          "--focus-position": `${prefs.focusMirrorY ? 100 - prefs.focusPosition : prefs.focusPosition}%`,
          "--focus-height": `${prefs.focusHeight}px`,
        }}
      >
        {prefs.focusLine && <div className="focus-band" aria-hidden="true" />}
        {prefs.focusMarker && (
          <span className="focus-marker" aria-hidden="true">
            {language === "ar" ? "◂" : "▸"}
          </span>
        )}
        <div
          className="focus-viewport"
          ref={viewport}
          tabIndex={0}
          aria-label={t("readingArea")}
          style={{
            transform: `scale(${prefs.focusMirrorX ? -1 : 1}, ${prefs.focusMirrorY ? -1 : 1})`,
          }}
          onWheelCapture={smoothScroll ? manualScrollIntent : undefined}
          onPointerDownCapture={smoothScroll ? manualScrollIntent : undefined}
          onTouchStartCapture={smoothScroll ? manualScrollIntent : undefined}
          onKeyDownCapture={
            smoothScroll
              ? (e) => {
                  if (
                    [
                      "ArrowUp",
                      "ArrowDown",
                      "PageUp",
                      "PageDown",
                      "Home",
                      "End",
                    ].includes(e.key)
                  )
                    manualScrollIntent();
                }
              : undefined
          }
          onScroll={() => {
            const node = viewport.current;
            if (smoothScroll && programmaticScroll.current) {
              if (Math.abs(node.scrollTop - expected.current) < 2)
                programmaticScroll.current = false;
              return;
            }
            if (Math.abs(node.scrollTop - expected.current) < 2) return;
            const target =
              node.scrollTop + (node.clientHeight * prefs.focusPosition) / 100;
            const nodes = [...node.querySelectorAll("[data-line]")];
            const closest = nodes.reduce(
              (best, n) =>
                Math.abs(n.offsetTop + n.offsetHeight / 2 - target) <
                Math.abs(best.offsetTop + best.offsetHeight / 2 - target)
                  ? n
                  : best,
              nodes[0],
            );
            if (closest) {
              expected.current = node.scrollTop;
              onSeek(lines[Number(closest.dataset.line)].start);
            }
          }}
        >
          <article
            ref={textHost}
            className={`focus-text ${prefs.focusWordTransition === "smooth" ? "focus-smooth-words" : ""}`}
            dir={language === "ar" ? "rtl" : "ltr"}
            lang={language}
            style={{
              fontFamily: viewFonts[prefs.viewFont],
              fontSize: prefs.fontSize,
              lineHeight: prefs.lineHeight,
              textAlign: prefs.textAlign,
              maxWidth: prefs.textWidth,
              paddingInline: prefs.viewMargin,
              paddingBlock: height,
              position: "relative",
            }}
          >
            {prefs.focusWord && prefs.focusWordTransition === "smooth" && (
              <FocusWordHighlight
                host={textHost}
                word={Math.min(words.length - 1, Math.floor(position))}
                layoutKey={[
                  height,
                  prefs.fontSize,
                  prefs.lineHeight,
                  prefs.viewFont,
                  prefs.viewMargin,
                  prefs.textWidth,
                  prefs.focusWords,
                  language,
                  prefs.arabicHarakat,
                ].join("|")}
              />
            )}
            {lines.slice(start, end).map((line, offset) => {
              const i = start + offset,
                current = i === index;
              return (
                <div
                  key={line.start}
                  ref={current ? active : null}
                  data-line={i}
                  dir={contentDirection(
                    body.slice(
                      words[line.start]?.start,
                      words[line.end - 1]?.end,
                    ),
                    language === "ar" ? "rtl" : "ltr",
                  )}
                  className={`focus-text-line ${current && prefs.focusLine ? "focus-active-line" : ""}`}
                  style={{
                    opacity: current
                      ? 1
                      : 1 -
                        (i < index
                          ? prefs.focusDimPrevious
                          : prefs.focusDimNext),
                  }}
                >
                  {words.slice(line.start, line.end).map((word, j) => {
                    const wi = line.start + j;
                    const highlighted =
                      prefs.focusWord &&
                      Math.min(words.length - 1, Math.floor(position)) === wi;
                    return (
                      <React.Fragment key={wi}>
                        {wi === 0 && body.slice(0, word.start)}
                        <span
                          data-word={wi}
                          aria-current={highlighted ? "true" : undefined}
                          className={
                            highlighted ? "focus-active-word" : undefined
                          }
                          onClick={() => onSeek(wi)}
                        >
                          <BidiText
                            text={display(body.slice(word.start, word.end))}
                          />
                        </span>
                        {display(
                          body.slice(
                            word.end,
                            words[wi + 1]?.start ?? body.length,
                          ),
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })}
          </article>
        </div>
      </div>
      <nav
        className="presentation-navigation"
        aria-label={t("focusNavigation")}
      >
        <Button
          variant="text"
          onClick={() => onSeek(index ? lines[index - 1].start : -1)}
          disabled={position <= 0 && baseWord === 0}
        >
          {t("previousLine")}
        </Button>
        <output>
          {formatNumber(index + (lines.length ? 1 : 0), t)} /{" "}
          {formatNumber(lines.length, t)}
        </output>
        <Button
          variant="text"
          onClick={() =>
            onSeek(
              lines[index + 1]?.start ??
                (baseWord + words.length < totalWords
                  ? words.length + 1
                  : words.length),
            )
          }
          disabled={
            position >= words.length && baseWord + words.length >= totalWords
          }
        >
          {t("nextLine")}
        </Button>
      </nav>
    </section>
  );
}
