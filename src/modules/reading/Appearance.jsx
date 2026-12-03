import React from "react";
import { backgrounds } from "../../core/prompter";
export default function Appearance({ settings, updateSettings, t }) {
  return (
    <fieldset className="background-picker">
      <legend>{t("background")}</legend>
      <div className="background-grid">
        {backgrounds.map((background) => (
          <button
            type="button"
            key={background}
            className={`background-choice reading-palette ${background}`}
            aria-pressed={settings.background === background}
            onClick={() => updateSettings({ background })}
          >
            <span className="background-sample" aria-hidden="true">
              {t("fontSample")}
            </span>
            <span>{t(background)}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
