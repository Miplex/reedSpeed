import React from "react";
import { Button } from "../../components/ui";
import { Play, X, Check } from "lucide-react";
import ReaderRange from "./ReaderRange";
import ReaderColorField from "./ReaderColorPicker";
export const mobileAccents = [
  "#eab65f",
  "#f36b73",
  "#e35baf",
  "#a46cda",
  "#4e94ef",
  "#20bedb",
  "#20b8ba",
  "#29c782",
  "#99d952",
  "#f6d338",
  "#ff9500",
];
export function mobileAppearance(settings) {
  const color =
    settings.mobileReaderAccent ||
    (settings.readerPlayColorMode === "custom"
      ? settings.readerPlayColor
      : null);
  const intensity = Number(settings.mobileReaderGlowIntensity ?? 70);
  return {
    color: /^#[0-9a-f]{6}$/i.test(color || "") ? color : mobileAccents[0],
    intensity: Number.isFinite(intensity)
      ? Math.max(0, Math.min(100, intensity))
      : 70,
    glow: settings.mobileReaderGlow !== false,
  };
}
export default function MobileReaderAppearance({
  settings,
  updateSettings,
  t,
}) {
  const appearance = mobileAppearance(settings);
  return (
    <fieldset className="reader-mobile-appearance">
      <legend>{t("readerAccent")}</legend>
      <div
        className="reader-accent-presets"
        role="group"
        aria-label={t("colorPresets")}
      >
        {mobileAccents.map((color) => (
          <button
            type="button"
            key={color}
            aria-label={color}
            aria-pressed={appearance.color.toLowerCase() === color}
            style={{ "--swatch": color }}
            onClick={() => updateSettings({ mobileReaderAccent: color })}
          >
            {appearance.color.toLowerCase() === color && <Check size={20} />}
          </button>
        ))}
      </div>
      <ReaderColorField
        t={t}
        label={t("readerCustomAccent")}
        value={appearance.color}
        onChange={(color) => updateSettings({ mobileReaderAccent: color })}
      />
      <label className="prompter-range">
        <span>
          {t("readerGlowIntensity")}
          <output>{appearance.intensity}%</output>
        </span>
        <ReaderRange
          type="range"
          min="0"
          max="100"
          step="1"
          aria-label={t("readerGlowIntensity")}
          value={appearance.intensity}
          onChange={(e) =>
            updateSettings({
              mobileReaderGlowIntensity: Number(e.target.value),
            })
          }
        />
      </label>
      <label className="check-label">
        <input
          type="checkbox"
          checked={appearance.glow}
          onChange={(e) =>
            updateSettings({ mobileReaderGlow: e.target.checked })
          }
        />
        {t("readerGlowEnabled")}
      </label>
      <Button
        variant="text"
        onClick={() =>
          updateSettings({
            mobileReaderAccent: mobileAccents[0],
            mobileReaderGlowIntensity: 70,
            mobileReaderGlow: true,
          })
        }
      >
        {t("readerAccentReset")}
      </Button>
      <div
        className="reader-accent-preview"
        aria-label={t("readerAccentPreview")}
      >
        <span className="reader-play-sample">
          <Play size={18} />
          {t("mobileContinue")}
        </span>
        <span className="reader-float-sample">
          <Play size={18} />
          <span>180</span>
          <X size={16} />
        </span>
        <span className="reader-accent-progress">
          <span />
        </span>
      </div>
    </fieldset>
  );
}
