import "fake-indexeddb/auto";
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect } from "vitest";
import {
  maskDefaults,
  validMask,
  readingMaskStyle,
} from "../src/core/readingMask";
import { Storage, defaults, validateBackup } from "../src/services/storage";
import Reading from "../src/modules/reading/Reading";
import { translate } from "../src/services/localization";

const text = {
  id: "mask",
  title: "Mask",
  language: "en",
  body: "First visible paragraph.\n\nSecond hidden paragraph.",
};
function render(settings = {}, language = "en", body = text.body) {
  return renderToString(
    <Reading
      text={{ ...text, language, body }}
      draft={{ id: "draft", wordPosition: 12 }}
      settings={{ ...defaults, ...settings }}
      t={(k) => translate("en", k)}
      updateSettings={() => {}}
    />,
  );
}
describe("Reading guide text mask", () => {
  it("keeps old settings and Normal mode entirely unmasked", () => {
    expect(validMask({})).toBe(true);
    expect(defaults.textDisplay).toBe("normal");
    expect(readingMaskStyle(maskDefaults)).toBeUndefined();
    expect(render()).not.toContain("mask-image:");
    expect(
      render({ textDisplay: "normal", maskOpacity: 1, maskStyle: "gradient" }),
    ).not.toContain("mask-image:");
  });
  it("switches normal → hard → gradient → normal without changing document DOM", () => {
    const variants = [
      {},
      { textDisplay: "maskBelow" },
      { textDisplay: "maskBelow", maskStyle: "gradient" },
      { textDisplay: "normal" },
    ].map((renderSettings) => render(renderSettings));
    const articles = variants.map(
      (html) => html.match(/<article[\s\S]*?<\/article>/)[0],
    );
    expect(new Set(articles).size).toBe(1);
    expect(variants[1]).toContain("mask-image:linear-gradient");
    expect(variants[1]).toContain("rgb(0 0 0 / 0)");
    expect(variants[2]).toContain("48px");
    expect(variants[3]).not.toContain("mask-image:");
  });
  it("uses the guide percentage and thickness clamp without scroll/font-dependent offsets", () => {
    const prefs = { ...maskDefaults, textDisplay: "maskBelow" };
    const hard = readingMaskStyle(prefs);
    expect(hard.maskImage).toContain("var(--mask-guide-position)");
    expect(hard.maskImage).toContain("var(--mask-guide-thickness) / 2");
    expect(hard.WebkitMaskImage).toBe(hard.maskImage);
    const gradient = readingMaskStyle({
      ...prefs,
      maskStyle: "gradient",
      maskTransitionHeight: 200,
      maskOpacity: 0.75,
    });
    expect(gradient.maskImage).toContain("min(100%");
    expect(gradient.maskImage).toContain("200px");
    expect(gradient.maskImage).toContain("rgb(0 0 0 / 0.25)");
  });
  for (const [language, body] of [
    ["ru", "Первый текст.\n\nВторой текст."],
    ["en", text.body],
    ["tr", "İlk metin.\n\nİkinci metin."],
    ["ar", "النص الأول.\n\nالنص الثاني."],
  ])
    it(`preserves all ${language} content across footer/background/font/mode changes`, () => {
      for (const footerMode of ["expanded", "compact", "hidden"])
        for (const background of [
          "paper",
          "sepia",
          "mist",
          "sage",
          "softGray",
          "graphite",
        ])
          for (const readingMode of ["auto", "standard"]) {
            const html = render(
              {
                textDisplay: "maskBelow",
                footerMode,
                background,
                readingMode,
                fontSize: 64,
                guidePosition: 100,
              },
              language,
              body,
            );
            expect(html).toContain(body.split("\n\n")[1]);
            expect(html).toContain(
              `dir="${language === "ar" ? "rtl" : "ltr"}"`,
            );
            expect(html).toContain("--mask-guide-position:100%");
          }
    });
  it("rejects invalid preferences and accepts both transition endpoints", () => {
    for (const patch of [
      { textDisplay: "overlay" },
      { maskStyle: "dim" },
      { maskOpacity: -1 },
      { maskOpacity: 1.1 },
      { maskOpacity: NaN },
      { maskTransitionHeight: Infinity },
      { maskTransitionHeight: 201 },
      { maskTransitionHeight: -1 },
    ])
      expect(validMask(patch)).toBe(false);
    expect(
      validMask({ ...maskDefaults, maskTransitionHeight: 0, maskOpacity: 0 }),
    ).toBe(true);
    expect(validMask({ ...maskDefaults, maskTransitionHeight: 200 })).toBe(
      true,
    );
  });
  it("persists mode switches and options after reopening and backup round-trip", async () => {
    const a = new Storage("mask-a-" + crypto.randomUUID()),
      b = new Storage("mask-b-" + crypto.randomUUID());
    try {
      await a.saveSettings({
        ...defaults,
        textDisplay: "maskBelow",
        maskStyle: "gradient",
        maskTransitionHeight: 72,
        maskOpacity: 1,
      });
      a.db.close();
      await a.db.open();
      expect(await a.settings()).toMatchObject({
        textDisplay: "maskBelow",
        maskStyle: "gradient",
        maskTransitionHeight: 72,
        maskOpacity: 1,
      });
      const backup = await a.export();
      expect(() => validateBackup(backup)).not.toThrow();
      await b.import(backup);
      expect(await b.settings()).toMatchObject({
        textDisplay: "maskBelow",
        maskTransitionHeight: 72,
      });
      await b.saveSettings({ ...(await b.settings()), textDisplay: "normal" });
      b.db.close();
      await b.db.open();
      expect(readingMaskStyle(await b.settings())).toBeUndefined();
    } finally {
      await a.db.delete();
      await b.db.delete();
    }
  });
});
