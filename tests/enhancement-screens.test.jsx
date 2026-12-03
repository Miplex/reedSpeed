import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { translate, createTranslator } from "../src/services/localization";
import { defaults } from "../src/services/storage";
import Goals, { GoalEditor } from "../src/modules/goals/Goals";
import QuestionEditor from "../src/modules/library/QuestionEditor";
import TextEditor from "../src/modules/library/TextEditor";
import Annotations from "../src/modules/library/Annotations";
import SessionDetails from "../src/modules/statistics/SessionDetails";
import { snapshotText } from "../src/core/history";
import catalog from "../src/data/texts/catalog";
const noop = () => {};
describe("Iteration 2 localization and rendering", () => {
  for (const lang of ["ru", "en", "tr", "ar"])
    it(`renders all added forms and details in ${lang} with Arabic content`, () => {
      const t = createTranslator(lang),
        text = {
          ...catalog[3],
          id: "custom",
          imported: true,
          originalBody: catalog[3].body,
        },
        settings = { ...defaults, uiLanguage: lang };
      expect(
        renderToString(
          <Goals t={t} goals={[]} sessions={[]} onSaveGoal={noop} />,
        ),
      ).toContain(t("readingGoals"));
      expect(
        renderToString(
          <GoalEditor t={t} goals={[]} onSave={noop} onClose={noop} />,
        ),
      ).toContain(t("goalTarget"));
      const questions = renderToString(
        <QuestionEditor t={t} text={text} onSave={noop} onCancel={noop} />,
      );
      expect(questions).toContain('dir="rtl"');
      expect(questions).toContain(t("addQuestion"));
      expect(
        renderToString(
          <TextEditor t={t} text={text} onSave={noop} onCancel={noop} />,
        ),
      ).toContain(t("originalText"));
      expect(
        renderToString(
          <Annotations t={t} text={text} onSave={noop} onDelete={noop} />,
        ),
      ).toContain(t("annotationsEmpty"));
      const session = {
        id: "s",
        textId: "custom",
        title: text.title,
        language: "ar",
        date: "2026-11-30T12:00:00Z",
        seconds: 60,
        wpm: 140,
        cpm: 700,
        words: 140,
        totalQuestions: 3,
        correctAnswers: 3,
        comprehension: 100,
        textSnapshot: snapshotText(text),
      };
      const details = renderToString(
        <SessionDetails
          session={session}
          sessions={[session]}
          answers={[{ id: "a", sessionId: "s", question: 0, answer: 1 }]}
          texts={[text]}
          t={t}
          settings={settings}
          navigate={noop}
          onOpen={noop}
        />,
      );
      expect(details).toContain(t("sessionDetails"));
      expect(details).toContain(text.questions[0].options[1]);
    });
  it("does not invent correctness for legacy answers without snapshots", () => {
    const t = (key) => translate("en", key),
      session = {
        id: "old",
        textId: catalog[0].id,
        title: "Old",
        language: "ru",
        date: "2026-11-30T12:00:00Z",
        seconds: 60,
        words: 100,
        wpm: 100,
        cpm: 500,
        totalQuestions: 3,
        comprehension: 67,
      };
    const html = renderToString(
      <SessionDetails
        t={t}
        session={session}
        sessions={[session]}
        texts={catalog}
        settings={defaults}
        answers={[{ id: "a", sessionId: "old", question: 0, answer: 1 }]}
        navigate={noop}
        onOpen={noop}
      />,
    );
    expect(html).toContain(t("legacySnapshot"));
    expect(html).toContain(t("legacyAnswer"));
  });
});
