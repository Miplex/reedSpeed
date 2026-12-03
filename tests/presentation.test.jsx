import "fake-indexeddb/auto";
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect } from "vitest";
import {
  effectivePresentation,
  presentationDefaults,
  validPresentation,
  paginateLines,
  pageAt,
  focusLines,
  sourceSlice,
} from "../src/core/presentation";
import {
  wordRanges,
  pickReadingPreferences,
  validDocumentPreferences,
} from "../src/core/prompter";
import { Storage, defaults, validateBackup } from "../src/services/storage";
import FocusView from "../src/modules/reading/FocusView";
import Reading from "../src/modules/reading/Reading";
import { translate } from "../src/services/localization";
const body = "One, two three.\n\nFour five! Six seven eight nine ten.";
const words = wordRanges(body);
describe("Additional reading presentations", () => {
  it("paginates whole measured lines without skipping or duplicating source words", () => {
    const layouts = words.map((w, i) => ({
      top: Math.floor(i / 2) * 40,
      bottom: Math.floor(i / 2) * 40 + 30,
    }));
    const small = paginateLines(layouts, 75),
      large = paginateLines(layouts, 200);
    expect(small).toEqual([
      { start: 0, end: 4 },
      { start: 4, end: 8 },
      { start: 8, end: 10 },
    ]);
    expect(large).toEqual([{ start: 0, end: 10 }]);
    expect(
      small.map((p) => sourceSlice(body, words, p.start, p.end)).join(""),
    ).toBe(body);
    for (const position of [0, 3, 4, 7, 9, 10]) {
      for (const pages of [small, large]) {
        const p = pages[pageAt(pages, position)];
        expect(p.start).toBeLessThanOrEqual(position);
        expect(p.end).toBeGreaterThanOrEqual(position);
      }
    }
    expect(paginateLines([], 100)).toEqual([]);
  });
  it("keeps paragraph spacing and oversized lines finite under mobile pagination", () => {
    expect(
      paginateLines(
        [
          { top: 0, bottom: 40 },
          { top: 0, bottom: 40 },
          { top: 100, bottom: 140 },
        ],
        20,
      ),
    ).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 3 },
    ]);
  });
  it("focus lines follow source word indices and paragraph breaks", () => {
    const lines = focusLines(body, words, 4);
    expect(lines[0]).toEqual({ start: 0, end: 3 });
    expect(lines.every((p) => p.end - p.start <= 4)).toBe(true);
    expect(lines.flatMap((p) => words.slice(p.start, p.end))).toEqual(words);
    expect(focusLines("", [], 8)).toEqual([]);
  });
  it("retains every existing mode and limits incompatible presentations without changing the mode", () => {
    for (const readingMode of ["auto", "standard", "guided", "rsvp", "block"]) {
      const prefs = { ...defaults, readingMode, readingPresentation: "book" };
      expect(effectivePresentation(prefs)).toBe(
        ["rsvp", "block"].includes(readingMode) ? "continuous" : "book",
      );
      const html = renderToString(
        <Reading
          text={{ id: "one", title: "Title", body, language: "en" }}
          draft={{ wordPosition: 4 }}
          settings={prefs}
          t={(k) => translate("en", k)}
        />,
      );
      expect(html).toContain(`value="${readingMode}"`);
      expect(html.includes('class="book-view')).toBe(
        !["rsvp", "block"].includes(readingMode),
      );
      expect(prefs.readingMode).toBe(readingMode);
    }
  });
  it("mirrors presentation only and preserves Arabic source word order and active word", () => {
    const ar = "هذا نص عربي جميل. كلمات أخرى هنا.",
      w = wordRanges(ar, "ar");
    const props = {
      body: ar,
      words: w,
      position: 3,
      prefs: { ...defaults, ...presentationDefaults, focusWords: 3 },
      language: "ar",
      t: (k) => k,
    };
    for (const [x, y] of [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ]) {
      const html = renderToString(
        <FocusView
          {...props}
          prefs={{ ...props.prefs, focusMirrorX: x, focusMirrorY: y }}
        />,
      );
      expect(html).toContain(`scale(${x ? -1 : 1}, ${y ? -1 : 1})`);
      expect(html).toContain('dir="rtl"');
      expect(
        [...html.matchAll(/data-word="(\d+)"/g)].map((m) => Number(m[1])),
      ).toEqual(w.map((_, i) => i));
      expect(html).toContain('data-word="3" aria-current="true"');
    }
  });
  it("supports independent line/word focus, marker and dimming in every locale", () => {
    for (const locale of ["ru", "en", "tr"]) {
      const html = renderToString(
        <FocusView
          body={body}
          words={words}
          position={4}
          language="en"
          onSeek={() => {}}
          t={(k) => translate(locale, k)}
          prefs={{
            ...defaults,
            ...presentationDefaults,
            focusWords: 3,
            focusLine: false,
            focusWord: false,
            focusMarker: false,
            focusDimPrevious: 0.8,
            focusDimNext: 0.4,
          }}
        />,
      );
      expect(html).not.toContain('aria-current="true"');
      expect(html).not.toContain('class="focus-marker"');
      expect(html).not.toContain('class="focus-band"');
      expect(html).toContain("opacity:0.6");
    }
  });
  it("validates new optional preferences and keeps legacy preferences valid", () => {
    expect(validDocumentPreferences({})).toBe(true);
    expect(validDocumentPreferences(presentationDefaults)).toBe(true);
    for (const patch of [
      { readingPresentation: "bad" },
      { focusWordTransition: "bad" },
      { focusWords: 0 },
      { focusWords: 1.5 },
      { viewFont: "bad" },
      { focusMirrorY: 1 },
      { viewMargin: 100 },
      { focusPosition: NaN },
      { focusDimNext: -1 },
    ])
      expect(validPresentation(patch)).toBe(false);
    expect(
      pickReadingPreferences({
        ...presentationDefaults,
        wordPosition: 7,
        elapsed: 1000,
      }),
    ).toEqual(presentationDefaults);
  });
  it("round-trips presentation settings, cursor and resume through existing storage and backup without migrations", async () => {
    const a = new Storage("presentation-a-" + crypto.randomUUID()),
      b = new Storage("presentation-b-" + crypto.randomUUID());
    try {
      const readingPreferences = {
        ...presentationDefaults,
        readingPresentation: "focus",
        focusWordTransition: "smooth",
        focusMirrorY: true,
        viewFont: "serif",
      };
      await a.draft({
        id: "draft",
        textId: "one",
        stage: "reading",
        wordPosition: 7.25,
        elapsed: 4000,
        readingPreferences,
      });
      await a.patchTextState("one", {
        readingPreferences,
        readingResume: {
          wordPosition: 7.25,
          elapsed: 4000,
          readingPreferences,
          sourceIdentity: "cp1",
        },
      });
      const backup = await a.export();
      expect(() => validateBackup(backup)).not.toThrow();
      await b.import(backup);
      expect(await b.draft()).toMatchObject({
        wordPosition: 7.25,
        elapsed: 4000,
        readingPreferences,
      });
      expect((await b.db.textStates.get("one")).readingResume).toMatchObject({
        wordPosition: 7.25,
        readingPreferences,
      });
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
});
