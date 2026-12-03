import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect } from "vitest";
import Dashboard from "../src/modules/dashboard/Dashboard";
import Library from "../src/modules/library/Library";
import Statistics from "../src/modules/statistics/Statistics";
import Settings from "../src/modules/settings/Settings";
import Comprehension from "../src/modules/comprehension/Comprehension";
import Reading from "../src/modules/reading/Reading";
import Results from "../src/modules/results/Results";
import { defaults } from "../src/services/storage";
import { translate, createTranslator } from "../src/services/localization";
import texts from "../src/data/texts/index.json";
const noop = () => {};
describe("Localized screens", () => {
  for (const language of ["ru", "en", "tr", "ar"])
    it(`renders every screen in ${language}`, () => {
      const props = {
        t: createTranslator(language),
        settings: { ...defaults, uiLanguage: language },
        texts,
        sessions: [],
        draft: null,
        onOpen: noop,
        navigate: noop,
        resume: noop,
        updateSettings: noop,
      };
      for (const Screen of [Dashboard, Library, Statistics, Settings])
        expect(renderToString(<Screen {...props} />)).toContain(
          translate(
            language,
            Screen === Dashboard ? "yourProgress" : Screen.name.toLowerCase(),
          ),
        );
      expect(
        renderToString(
          <Comprehension {...props} text={texts[0]} draft={{ selected: [] }} />,
        ),
      ).toContain(texts[0].questions[0].prompt);
      expect(
        renderToString(
          <Results
            {...props}
            result={{
              title: "Result",
              id: "s",
              language: "ru",
              wpm: 100,
              cpm: 500,
              comprehension: null,
              seconds: 20,
              words: 30,
              totalQuestions: 0,
            }}
          />,
        ),
      ).toContain(translate(language, "unscored"));
    });
  it("keeps a fresh reading session paused until layout and fonts are ready", () => {
    const html = renderToString(
      <Reading
        text={texts[0]}
        draft={{ id: "s", elapsed: 0 }}
        settings={defaults}
        t={(key) => translate("en", key)}
        autoStart
        isDark={false}
      />,
    );
    expect(html).toContain(texts[0].body.split("\n\n")[0]);
    expect(html).toContain('aria-label="Resume reading"');
    expect(html).toContain('aria-busy="true"');
  });
  it("renders Arabic content in RTL without changing interface language", () => {
    const html = renderToString(
      <Comprehension
        t={(key) => translate("en", key)}
        text={texts[3]}
        draft={{ selected: [] }}
      />,
    );
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('lang="ar"');
    expect(html).toContain("A moment to reflect");
  });
});
