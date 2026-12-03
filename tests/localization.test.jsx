import "fake-indexeddb/auto";
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { transformSync } from "esbuild";
import {
  dictionaries,
  interfaceLanguages,
  createTranslator,
  translate,
  directionFor,
  formatNumber,
} from "../src/services/localization";
import { defaults, Storage, validateBackup } from "../src/services/storage";
import Reading from "../src/modules/reading/Reading";
import BlockControls from "../src/modules/reading/BlockControls";
import Settings from "../src/modules/settings/Settings";
import QuestionEditor from "../src/modules/library/QuestionEditor";
import TextEditor from "../src/modules/library/TextEditor";
import TextDetails from "../src/modules/library/TextDetails";
import Annotations from "../src/modules/library/Annotations";
import Comprehension from "../src/modules/comprehension/Comprehension";
import SessionDetails from "../src/modules/statistics/SessionDetails";
import { GoalEditor } from "../src/modules/goals/Goals";
import { snapshotText } from "../src/core/history";
const noop = () => {};
const list = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? list(dir + "/" + e.name) : [dir + "/" + e.name],
  );
const content = {
  id: "localization",
  title: "Original English title",
  body: "Original English paragraph.\n\nAnother paragraph.",
  language: "en",
  category: "personal",
  difficulty: "intermediate",
  imported: true,
  originalBody: "Original English paragraph.",
  questions: [
    {
      prompt: "Original English question?",
      options: ["First original answer", "Second original answer"],
      correct: 0,
    },
  ],
};
describe("Complete interface localization", () => {
  it("has complete, nonempty, matching dictionaries and interpolation placeholders for all four UI locales", () => {
    expect(interfaceLanguages).toEqual(["ru", "en", "tr", "ar"]);
    for (const locale of interfaceLanguages) {
      expect(Object.keys(dictionaries[locale]).sort()).toEqual(
        Object.keys(dictionaries.en).sort(),
      );
      for (const [key, value] of Object.entries(dictionaries.en)) {
        expect(dictionaries[locale][key].trim(), locale + ":" + key).not.toBe(
          "",
        );
        const parameters = (s) =>
          [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
        expect(
          parameters(dictionaries[locale][key]),
          locale + ":" + key,
        ).toEqual(parameters(value));
        if (locale === "ar")
          expect(dictionaries.ar[key], key).toMatch(/[\u0600-\u06ff]/);
      }
    }
  });
  it("has no static missing translation keys anywhere in application code", () => {
    for (const file of list("src").filter((p) => /\.(jsx|js)$/.test(p))) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/\bt\(["']([^"']+)["']\s*[,)]/g))
        expect(
          Object.hasOwn(dictionaries.en, match[1]),
          file + ":" + match[1],
        ).toBe(true);
    }
  });
  it("keeps user-facing JSX literals centralized, with only brand marks exempted", () => {
    const brands = new Set([
      "READSPEED",
      "ReadSpeed",
      "readspeed",
      "r.",
      "READSPEED / 01",
    ]);
    for (const file of list("src").filter((p) => p.endsWith(".jsx"))) {
      const { code } = transformSync(readFileSync(file, "utf8"), {
        loader: "jsx",
        charset: "utf8",
        jsx: "automatic",
      });
      for (const match of code.matchAll(/children: ("(?:[^"\\]|\\.)*")/g)) {
        const literal = JSON.parse(match[1]).trim();
        if (/[a-zA-Z\u0400-\u04ff\u0600-\u06ff]/.test(literal))
          expect(brands.has(literal), file + ":" + literal).toBe(true);
      }
      expect(readFileSync(file, "utf8")).not.toMatch(
        /(?:aria-label|placeholder|title)="[A-Za-zА-Яа-я][^"{}]*"/,
      );
    }
  });
  it("translates known English leaks, including hidden reading settings and Original actions", () => {
    expect(translate("ru", "blockReading")).toBe("Блочное чтение");
    expect(translate("ru", "guidedTeleprompter")).toBe(
      "Телесуфлёр с направляющей",
    );
    expect(translate("tr", "blockReading")).not.toContain("Block Reading");
    for (const locale of ["ru", "tr", "ar"])
      for (const key of [
        "blockReading",
        "guidedTeleprompter",
        "surfaceoriginal",
        "surfaceReset",
        "readingPresentation",
      ])
        expect(dictionaries[locale][key]).not.toBe(dictionaries.en[key]);
    expect(translate("unknown", "library")).toBe("Library");
  });
  it("formats dynamic messages and numbers by UI locale", () => {
    for (const locale of interfaceLanguages) {
      const t = createTranslator(locale);
      const message = t("questionPosition", {
        current: formatNumber(2, t),
        total: formatNumber(10, t),
      });
      expect(message).not.toContain("{");
      expect(message).toContain(formatNumber(2, locale));
      expect(directionFor(locale)).toBe(locale === "ar" ? "rtl" : "ltr");
    }
    expect(formatNumber(1234.5, "ar")).toMatch(/[٠-٩]/);
  });
  for (const locale of interfaceLanguages)
    it(`${locale}: covers interactive panels, confirmations, all modes and independent English/Arabic content`, () => {
      const missing = new Set();
      const base = createTranslator(locale);
      const t = Object.assign(
        (key, params) => {
          if (!Object.hasOwn(dictionaries[locale], key)) missing.add(key);
          return base(key, params);
        },
        { locale },
      );
      const settings = { ...defaults, uiLanguage: locale };
      const panels = [
        <Settings settings={settings} updateSettings={noop} t={t} />,
        <TextEditor text={content} onSave={noop} onCancel={noop} t={t} />,
        <QuestionEditor text={content} onSave={noop} onCancel={noop} t={t} />,
        <TextDetails text={content} onClose={noop} onStart={noop} t={t} />,
        <Annotations text={content} t={t} selection={{ start: 0, end: 8 }} />,
        <GoalEditor t={t} goals={[]} onSave={noop} onClose={noop} />,
      ];
      const session = {
        id: "s",
        textId: content.id,
        title: content.title,
        language: "en",
        date: "2026-12-03T08:00:00Z",
        seconds: 60,
        wpm: 150,
        cpm: 700,
        words: 150,
        totalQuestions: 1,
        correctAnswers: 1,
        comprehension: 100,
        textSnapshot: snapshotText(content),
      };
      panels.push(
        <SessionDetails
          session={session}
          sessions={[session]}
          answers={[{ id: "a", sessionId: "s", question: 0, answer: 1 }]}
          texts={[content]}
          settings={settings}
          t={t}
          navigate={noop}
        />,
      );
      for (const panel of panels)
        expect(renderToString(panel)).not.toContain("undefined");
      for (const language of ["en", "ar"]) {
        const text =
          language === "ar"
            ? {
                ...content,
                language: "ar",
                body: "هذا نص عربي أصلي.\n\nفقرة أخرى.",
                questions: [
                  {
                    prompt: "سؤال أصلي؟",
                    options: ["إجابة أولى", "إجابة ثانية"],
                    correct: 0,
                  },
                ],
              }
            : content;
        for (const readingMode of [
          "standard",
          "auto",
          "guided",
          "rsvp",
          "block",
        ])
          for (const blockVariant of readingMode === "block"
            ? ["A", "B", "C", "D", "E"]
            : ["A"]) {
            const html = renderToString(
              <Reading
                text={text}
                draft={{ wordPosition: 3.25 }}
                settings={{ ...settings, readingMode, blockVariant }}
                t={t}
              />,
            );
            expect(html).toContain(`dir="${directionFor(language)}"`);
            expect(html).toContain(`lang="${language}"`);
            if (locale !== "en") expect(html).not.toContain(">Block Reading<");
          }
        for (const readingPresentation of ["book", "focus"])
          renderToString(
            <Reading
              text={text}
              draft={{ wordPosition: 2 }}
              settings={{
                ...settings,
                readingMode: "standard",
                readingPresentation,
              }}
              t={t}
            />,
          );
        const quiz = renderToString(
          <Comprehension text={text} draft={{ selected: [0] }} t={t} />,
        );
        expect(quiz).toContain(text.questions[0].prompt);
        expect(quiz).not.toMatch(/\{(?:current|total|start|end)\}/);
      }
      for (const blockVariant of ["A", "B", "C", "D", "E"])
        renderToString(
          <BlockControls
            prefs={{ ...settings, blockVariant }}
            t={t}
            updateSettings={noop}
          />,
        );
      expect([...missing]).toEqual([]);
      const form = renderToString(panels[0]);
      expect(form).toContain('value="ar"');
    });
  it("round-trips Arabic interface preferences and independent English content/progress without migrations", async () => {
    const a = new Storage("locale-a-" + crypto.randomUUID()),
      b = new Storage("locale-b-" + crypto.randomUUID());
    try {
      await a.saveSettings({
        ...defaults,
        uiLanguage: "ar",
        readingLanguage: "tr",
      });
      const text = await a.saveText(content);
      await a.draft({
        id: "draft",
        textId: text.id,
        stage: "reading",
        wordPosition: 3.25,
        elapsed: 4000,
        readingPreferences: {
          readingMode: "block",
          blockVariant: "B",
          blockLines: 6,
        },
      });
      const backup = await a.export();
      expect(() => validateBackup(backup)).not.toThrow();
      await b.import(backup);
      expect(await b.settings()).toMatchObject({
        uiLanguage: "ar",
        readingLanguage: "tr",
      });
      expect(await b.db.texts.get(text.id)).toMatchObject({
        language: "en",
        body: content.body,
      });
      expect(await b.draft()).toMatchObject({
        wordPosition: 3.25,
        elapsed: 4000,
        readingPreferences: { blockVariant: "B", blockLines: 6 },
      });
      expect(b.db.verno).toBe(3);
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
});
