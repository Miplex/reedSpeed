import { formatNumber } from "../../services/localization";
import React, { useLayoutEffect, useRef, useState } from "react";
import { arabicProjection } from "../../core/arabic";
import BidiText from "../../components/BidiText";
import { contentDirection } from "../../core/textDirection";
import { sourceRange } from "../../core/domText";
import {
  pageAt,
  paginateLines,
  sourceSlice,
  viewFonts,
} from "../../core/presentation";
import { Button } from "../../components/ui";
import "./presentation.css";

function PageText({ body, words, start, end, language, harakat }) {
  return sourceSlice(body, words, start, end)
    .split(/\n\s*\n/)
    .map((p, i) => (
      <p key={i} dir={contentDirection(p, language === "ar" ? "rtl" : "ltr")}>
        <BidiText text={arabicProjection(p, language, harakat).text} />
      </p>
    ));
}
export default function BookView({
  body,
  words,
  position,
  prefs,
  language,
  onSeek,
  t,
  baseWord = 0,
  totalWords = words.length,
  navigation,
}) {
  const host = useRef(null),
    measure = useRef(null),
    content = useRef(null);
  const [layout, setLayout] = useState({
    pages: [],
    columns: 1,
    width: 300,
    height: 300,
  });
  const typography = {
    fontFamily: viewFonts[prefs.viewFont],
    fontSize: prefs.fontSize,
    lineHeight: prefs.lineHeight,
    textAlign: prefs.textAlign,
    "--paragraph-spacing": `${prefs.paragraphSpacing}em`,
  };
  useLayoutEffect(() => {
    let disposed = false;
    const reflow = () => {
      if (!host.current || !measure.current) return;
      const rect = host.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const columns = prefs.bookSpread && rect.width >= 700 ? 2 : 1;
      const width = Math.max(
        1,
        Math.min(
          prefs.textWidth,
          (rect.width - (columns - 1) * 24) / columns - prefs.viewMargin * 2,
        ),
      );
      const height = Math.max(1, rect.height - prefs.viewMargin * 2);
      measure.current.style.width = `${width}px`;
      const nodes = [...content.current.querySelectorAll("p")];
      const layouts = [];
      let utfStart = 0,
        wi = 0;
      // Text nodes retain source-to-display mapping even when harakat are hidden.
      const sourceParagraphs = body.split(/\n\s*\n/);
      for (let pi = 0; pi < nodes.length; pi++) {
        const raw = sourceParagraphs[pi],
          p = nodes[pi];
        utfStart = body.indexOf(raw, utfStart);
        const projection = arabicProjection(raw, language, prefs.arabicHarakat);
        while (wi < words.length && words[wi].start < utfStart + raw.length) {
          const range = sourceRange(
            p,
            projection.toDisplay(words[wi].start - utfStart),
            projection.toDisplay(words[wi].end - utfStart),
          );
          const r = range.getBoundingClientRect();
          layouts.push({ top: r.top, bottom: r.bottom });
          wi++;
        }
        utfStart += raw.length;
      }
      const pages = paginateLines(layouts, height);
      setLayout({ pages, columns, width, height });
    };
    reflow();
    const observer = new ResizeObserver(reflow);
    observer.observe(host.current);
    (document.fonts?.ready || Promise.resolve()).then(() => {
      if (!disposed) reflow();
    });
    document.fonts?.addEventListener?.("loadingdone", reflow);
    return () => {
      disposed = true;
      observer.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", reflow);
    };
  }, [
    body,
    words,
    prefs.fontSize,
    prefs.lineHeight,
    prefs.textWidth,
    prefs.textAlign,
    prefs.paragraphSpacing,
    prefs.viewFont,
    prefs.viewMargin,
    prefs.bookSpread,
    prefs.arabicHarakat,
    language,
  ]);
  const index = pageAt(layout.pages, position);
  const first = Math.floor(index / layout.columns) * layout.columns;
  const previous = first - layout.columns,
    next = first + layout.columns;
  const turn = (direction) => {
    const target = direction < 0 ? previous : next;
    if (target >= 0 && target < layout.pages.length)
      onSeek(layout.pages[target].start);
    else if (direction < 0 && baseWord > 0) onSeek(-1);
    else if (direction > 0 && baseWord + words.length < totalWords)
      onSeek(words.length + 1);
  };
  useLayoutEffect(() => {
    if (navigation) navigation.current = turn;
    return () => {
      if (navigation) navigation.current = null;
    };
  });
  return (
    <section
      className="book-view presentation-view"
      aria-label={t("presentationbook")}
    >
      <div
        className="book-pages"
        ref={host}
        dir={language === "ar" ? "rtl" : "ltr"}
        lang={language}
      >
        <div
          ref={measure}
          className="book-measure book-page-text"
          style={typography}
          aria-hidden="true"
        >
          <div ref={content}>
            <PageText
              body={body}
              words={words}
              start={0}
              end={words.length}
              language={language}
              harakat={prefs.arabicHarakat}
            />
          </div>
        </div>
        {layout.pages.slice(first, first + layout.columns).map((page, i) => (
          <article
            key={first + i}
            className="book-page-text book-page"
            style={{
              ...typography,
              width: layout.width,
              paddingBlock: prefs.viewMargin,
            }}
            data-page={first + i + 1}
            data-start-word={page.start}
            data-end-word={page.end}
          >
            <PageText
              body={body}
              words={words}
              start={page.start}
              end={page.end}
              language={language}
              harakat={prefs.arabicHarakat}
            />
          </article>
        ))}
      </div>
      <nav className="presentation-navigation" aria-label={t("bookNavigation")}>
        <Button
          variant="text"
          onClick={() => turn(-1)}
          disabled={previous < 0 && baseWord === 0}
        >
          {t("previousPage")}
        </Button>
        <output aria-live="polite">
          {t("page")} {formatNumber(layout.pages.length ? first + 1 : 0, t)}
          {layout.columns === 2 && first + 1 < layout.pages.length
            ? `–${formatNumber(first + 2, t)}`
            : ""}{" "}
          / {formatNumber(layout.pages.length, t)}{" "}
          {baseWord > 0 || totalWords > words.length
            ? t("loadedWindowPages")
            : ""}
        </output>
        <Button
          variant="text"
          onClick={() => turn(1)}
          disabled={
            next >= layout.pages.length && baseWord + words.length >= totalWords
          }
        >
          {t("nextPage")}
        </Button>
      </nav>
    </section>
  );
}
