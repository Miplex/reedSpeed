// @vitest-environment jsdom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { zlibSync, strToU8 } from "fflate";
import BidiText from "../src/components/BidiText";
import { contentDirection } from "../src/core/textDirection";
import { sourceRange } from "../src/core/domText";
import { wordRanges } from "../src/core/prompter";
import { TextAnalyzer } from "../src/core/reading";
import { arabicProjection } from "../src/core/arabic";
import { incompleteUnicodeMap } from "../src/services/pdfTextQuality";
import { textParagraphs } from "../src/core/annotations";
import { makeBlocks, blockText } from "../src/core/blocks";
import { defaults } from "../src/services/storage";
import BlockDisplay from "../src/modules/reading/BlockDisplay";
import FocusView from "../src/modules/reading/FocusView";
import { translate } from "../src/services/localization";
const cases = [
  "الكتاب",
  "بِسْمِ اللَّهِ",
  "مُعَلِّمٌ كِتَابًا",
  "أَحْمَدُ إِيمَانٌ آيَةٌ مُؤْمِنٌ سُئِلَ",
  "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ.",
  "Термин (الصَّرْف): морфология, пример بِسْمِ اللَّهِ.",
  "Arabic grammar: مُعَلِّمٌ (teacher), PDF 2.",
  "سَنَةُ ٢٠٢٦، رقم 123 (PDF).",
  "Слово\tمُعَلِّمٌ\tучитель\nПадеж\tمَجْرُورٌ\tродительный",
];
function dom(element) {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(element);
  return host;
}
describe("Arabic Unicode rendering and source boundaries", () => {
  for (const source of cases)
    it(`preserves characters, word boundaries and mapped DOM ranges: ${source.slice(0, 25)}`, () => {
      const host = dom(
          <p dir={contentDirection(source)}>
            <BidiText text={source} />
          </p>,
        ),
        p = host.querySelector("p");
      expect(p.textContent).toBe(source);
      const words = wordRanges(source, "ar");
      expect(words.length).toBe(TextAnalyzer.analyze(source, "ar").words);
      for (const word of words)
        expect(sourceRange(p, word.start, word.end).toString()).toBe(
          source.slice(word.start, word.end),
        );
      const view = arabicProjection(source, "ar", "without");
      const clean = dom(
        <p>
          <BidiText text={view.text} />
        </p>,
      ).querySelector("p");
      for (const word of words)
        expect(
          sourceRange(
            clean,
            view.toDisplay(word.start),
            view.toDisplay(word.end),
          ).toString(),
        ).toBe(
          arabicProjection(source.slice(word.start, word.end), "ar", "without")
            .text,
        );
      expect(arabicProjection(source, "ar", "with").text).toBe(source);
    });
  it("isolates Arabic and LTR runs without making Russian paragraphs RTL or moving punctuation in source", () => {
    const source = "Разбор (الصَّرْف) и English: 123.";
    const host = dom(
      <p dir={contentDirection(source)}>
        <BidiText text={source} />
      </p>,
    );
    expect(host.querySelector("p").dir).toBe("ltr");
    expect(host.querySelector('bdi[dir="rtl"]').textContent).toBe("الصَّرْف");
    expect(host.textContent).toBe(source);
    expect(contentDirection("123 — بِسْمِ اللَّهِ (PDF)")).toBe("rtl");
    const table = dom(
      <table>
        <tbody>
          <tr>
            <td dir="ltr">
              <BidiText text="Падеж (مَجْرُورٌ)" />
            </td>
            <td dir="rtl">
              <BidiText text="بِسْمِ اللَّهِ" />
            </td>
          </tr>
        </tbody>
      </table>,
    );
    expect(table.querySelectorAll("td")[0].dir).toBe("ltr");
    expect(table.querySelectorAll("td")[1].textContent).toBe("بِسْمِ اللَّهِ");
  });
  it("fallback includes every attached mark and agrees with the shared analyzer", () => {
    vi.stubGlobal("Intl", { Segmenter: undefined });
    try {
      for (const source of [
        "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ",
        "مُعَلِّمٌ يَقْرَأُ كِتَابًا",
        "Cafe\u0301 İstanbul’da",
      ]) {
        const words = wordRanges(source, "ar");
        expect(words.map((w) => source.slice(w.start, w.end))).toEqual(
          source.split(" "),
        );
        expect(TextAnalyzer.analyze(source, "ar", true).words).toBe(
          words.length,
        );
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
  for (const variant of ["A", "B", "C", "D", "E"])
    it(`${variant} displays complete Arabic source words and preserves source ordering`, () => {
      const body = "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ.\n\nРусский разбор (الصَّرْف).",
        words = wordRanges(body, "ar");
      const prefs = {
        ...defaults,
        readingMode: "block",
        blockVariant: variant,
      };
      const blocks = makeBlocks(
        words,
        textParagraphs(body),
        words.map((w, i) => ({ ...w, y: Math.floor(i / 2) * 40 })),
        prefs,
      );
      const original = body;
      for (let index = 0; index < blocks.length; index++) {
        const host = dom(
          <BlockDisplay
            body={body}
            words={words}
            blocks={blocks}
            index={index}
            prefs={prefs}
            language="ar"
            t={(k) => translate("en", k)}
          />,
        );
        expect(
          [...host.querySelectorAll(".block-active p")].map(
            (p) => p.textContent,
          ),
        ).toEqual(
          textParagraphs(blockText(body, words, blocks[index])).map(
            (p) => p.body,
          ),
        );
      }
      expect(body).toBe(original);
    });
  it("Focus highlights the whole Arabic word including its marks, not individual letters", () => {
    const body = "مُعَلِّمٌ يَقْرَأُ كِتَابًا.",
      words = wordRanges(body, "ar");
    const host = dom(
      <FocusView
        body={body}
        words={words}
        position={1}
        prefs={{ ...defaults, focusWord: true }}
        language="ar"
        onSeek={() => {}}
        t={(k) => translate("en", k)}
      />,
    );
    const selected = host.querySelector(".focus-active-word");
    expect(selected.dataset.word).toBe("1");
    expect(selected.textContent).toBe("يَقْرَأُ");
    expect(host.querySelectorAll("[data-word]")).toHaveLength(words.length);
  });
});

describe("PDF Unicode map diagnostics never rewrite text", () => {
  const cmap = (bad) =>
    `begincmap\n/CMapType 2 def\n2 beginbfchar\n<0001> <0628>\n<0002> ${bad ? "<>" : "<0650>"}\nendbfchar\nendcmap`;
  function pdf(body, compressed = false) {
    const data = compressed ? zlibSync(strToU8(body)) : strToU8(body);
    const before = strToU8(
        `%PDF-1.7\n28 0 obj\n<<${compressed ? "/Filter /FlateDecode" : ""}/Length ${data.length}>>\nstream\n`,
      ),
      after = strToU8("\nendstream\nendobj\n%%EOF");
    const out = new Uint8Array(before.length + data.length + after.length);
    out.set(before);
    out.set(data, before.length);
    out.set(after, before.length + data.length);
    return out;
  }
  for (const compressed of [false, true])
    it(`detects explicit empty Unicode mappings, compressed=${compressed}, including hidden font references`, () => {
      const data = pdf(cmap(true), compressed),
        copy = data.slice();
      expect(incompleteUnicodeMap(data)).toBe(true);
      expect(data).toEqual(copy);
      expect(incompleteUnicodeMap(pdf(cmap(false), compressed))).toBe(false);
    });
  it("does not label comments, normal page text or unrelated encodings as broken Unicode maps", () => {
    expect(incompleteUnicodeMap(pdf("BT (beginbfchar <0001> <>) Tj ET"))).toBe(
      false,
    );
    expect(
      incompleteUnicodeMap(
        pdf(cmap(false).replace("2 beginbfchar", "% <0001> <>\n2 beginbfchar")),
      ),
    ).toBe(false);
    expect(
      incompleteUnicodeMap(pdf(cmap(true).replace("CMapType 2", "CMapType 1"))),
    ).toBe(false);
  });
});
