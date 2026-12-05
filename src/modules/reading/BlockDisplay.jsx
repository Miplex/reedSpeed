import { directionFor, formatNumber } from "../../services/localization";
import { hasBlockNavigation, swipeDirection } from "../../core/blockNavigation";
import { textParagraphs } from "../../core/annotations";
import { arabicProjection, arabicText } from "../../core/arabic";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import { sourceRange } from "../../core/domText";
import React, { useRef, useLayoutEffect, useMemo } from "react";
import { blockText } from "../../core/blocks";
export default function BlockDisplay({
  body,
  words,
  blocks,
  index,
  prefs,
  t,
  language,
  baseWord = 0,
  readPosition = 0,
  running = false,
  sections = [],
  basePoint = 0,
  onNavigate,
}) {
  const display = useRef(null),
    swipeStart = useRef(null);
  const current = blocks[index];
  const parts = useMemo(
    () => textParagraphs(blockText(body, words, current)),
    [body, words, current],
  );
  useLayoutEffect(() => {
    const host = display.current;
    const active = host?.querySelector(".block-active");
    if (host && active)
      host.scrollTop = Math.max(
        0,
        active.offsetTop -
          Math.max(42, (host.clientHeight - active.offsetHeight) / 2),
      );
  }, [index, baseWord, prefs.blockVariant, prefs.readingMode]);
  useLayoutEffect(() => {
    if (
      !running ||
      !prefs.blockAuto ||
      !["B", "C"].includes(prefs.blockVariant)
    )
      return;
    const host = display.current,
      block = blocks[index];
    if (!host || !block) return;
    const wi = Math.min(block.end - 1, Math.max(block.start, readPosition));
    const local =
      words[wi]?.start - (block.start === 0 ? 0 : words[block.start].start);

    for (const [pi, p] of [
      ...host.querySelectorAll(".block-active p"),
    ].entries()) {
      const original = parts[pi].body,
        offset = parts[pi].utfStart,
        projection = arabicProjection(original, language, prefs.arabicHarakat);
      if (local >= offset && local < offset + original.length && p.firstChild) {
        const range = sourceRange(
          p,
          projection.toDisplay(local - offset),
          projection.toDisplay(
            Math.min(
              original.length,
              local - offset + words[wi].end - words[wi].start,
            ),
          ),
        );
        const rect = range.getBoundingClientRect(),
          bounds = host.getBoundingClientRect();
        if (rect.bottom > bounds.bottom - 24)
          host.scrollTop += rect.bottom - bounds.bottom + 24;
        break;
      }
    }
  }, [readPosition, index, running, prefs.blockAuto, prefs.blockVariant]);
  const variant = prefs.readingMode === "rsvp" ? "E" : prefs.blockVariant;
  const visibleIndices = [index];
  if (variant === "B") {
    if (!prefs.blockHidePrevious && index > 0)
      visibleIndices.unshift(index - 1);
    if (!prefs.blockHideFuture && index < blocks.length - 1)
      visibleIndices.push(index + 1);
  }
  return (
    <div
      ref={display}
      className={`block-display block-display-${variant}`}
      dir={language === "ar" ? "rtl" : "ltr"}
      lang={language}
      onTouchStart={(e) => {
        swipeStart.current =
          hasBlockNavigation(prefs) &&
          prefs.blockSwipes &&
          e.touches.length === 1
            ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
            : null;
      }}
      onTouchCancel={() => {
        swipeStart.current = null;
      }}
      onTouchEnd={(e) => {
        const start = swipeStart.current;
        swipeStart.current = null;
        if (!start || !prefs.blockSwipes || !window.getSelection()?.isCollapsed)
          return;
        const end = e.changedTouches[0];
        const direction = swipeDirection(start, {
          x: end.clientX,
          y: end.clientY,
        });
        if (direction) onNavigate?.(direction);
      }}
    >
      <span
        className="block-position"
        dir={directionFor(t.locale)}
        lang={t.locale}
      >
        {t("wordRange", {
          start: formatNumber(baseWord + (current?.start || 0) + 1, t),
          end: formatNumber(baseWord + (current?.end || words.length), t),
        })}
      </span>
      <div
        className="block-content"
        style={{
          fontSize: prefs.fontSize,
          lineHeight: prefs.lineHeight,
          maxWidth: prefs.textWidth,
          textAlign: prefs.textAlign,
          "--block-paragraph-spacing": `${prefs.paragraphSpacing}em`,
        }}
      >
        {visibleIndices.map((blockIndex) => {
          const block = blocks[blockIndex],
            active = blockIndex === index;
          const blockParts = active
            ? parts
            : textParagraphs(blockText(body, words, block));
          const sourceOffset =
            basePoint + (block?.start ? words[block.start].offset : 0);
          return (
            <div
              className={`block-fragment ${active ? "block-active" : "block-context"} ${prefs.mirror ? "mirrored" : ""}`}
              key={`${baseWord}-${block?.start}`}
              aria-hidden={active ? undefined : true}
              data-start-word={block?.start}
              data-end-word={block?.end}
            >
              {blockParts.map((part, i) => {
                const heading = sections.some(
                  (s) =>
                    s.start === sourceOffset + part.start &&
                    s.title?.trim() === part.body.trim(),
                );
                return (
                  <p
                    key={i}
                    dir={contentDirection(
                      part.body,
                      language === "ar" ? "rtl" : "ltr",
                    )}
                    role={heading ? "heading" : undefined}
                    aria-level={heading ? 2 : undefined}
                  >
                    <BidiText
                      text={arabicText(
                        part.body,
                        language,
                        prefs.arabicHarakat,
                      )}
                    />
                  </p>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
