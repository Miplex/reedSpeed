import ReaderRange from "./ReaderRange";
import React from "react";
import { Select } from "../../components/ui";
export default function PresentationControls({ prefs, updateSettings, t }) {
  const supported = ["standard", "auto", "guided"].includes(prefs.readingMode);
  const range = (key, min, max, step = 1) => (
    <label className="prompter-range" key={key}>
      <span>
        {t(key)} <output>{prefs[key]}</output>
      </span>
      <ReaderRange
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
  const check = (key) => (
    <label className="prompter-check" key={key}>
      <input
        type="checkbox"
        checked={prefs[key]}
        onChange={(e) => updateSettings({ [key]: e.target.checked })}
      />
      {t(key)}
    </label>
  );
  return (
    <fieldset className="presentation-settings">
      <legend>{t("readingPresentation")}</legend>
      <Select
        label={t("readingPresentation")}
        aria-label={t("readingPresentation")}
        value={prefs.readingPresentation}
        disabled={!supported}
        onChange={(e) =>
          updateSettings({ readingPresentation: e.target.value })
        }
      >
        {["continuous", "book", "focus"].map((v) => (
          <option key={v} value={v}>
            {t("presentation" + v)}
          </option>
        ))}
      </Select>
      {!supported && <p className="small">{t("presentationUnavailable")}</p>}
      {supported && prefs.readingPresentation !== "continuous" && (
        <>
          <Select
            label={t("viewFont")}
            aria-label={t("viewFont")}
            value={prefs.viewFont}
            onChange={(e) => updateSettings({ viewFont: e.target.value })}
          >
            {["sans", "serif", "mono"].map((v) => (
              <option key={v} value={v}>
                {t("font" + v)}
              </option>
            ))}
          </Select>
          {range("viewMargin", 8, 80)}
          {prefs.readingPresentation === "book" ? (
            check("bookSpread")
          ) : (
            <>
              {range("focusWords", 1, 30)}
              {check("focusLine")}
              {check("focusWord")}
              {prefs.focusWord && (
                <Select
                  label={t("focusWordTransition")}
                  aria-label={t("focusWordTransition")}
                  value={prefs.focusWordTransition}
                  onChange={(e) =>
                    updateSettings({ focusWordTransition: e.target.value })
                  }
                >
                  <option value="instant">{t("focusTransitionInstant")}</option>
                  <option value="smooth">{t("focusTransitionSmooth")}</option>
                </Select>
              )}
              {range("focusDimPrevious", 0, 1, 0.05)}
              {range("focusDimNext", 0, 1, 0.05)}
              {range("focusPosition", 10, 85)}
              {range("focusHeight", 24, 240)}
              {check("focusMarker")}
              {check("focusMirrorX")}
              {check("focusMirrorY")}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
