import ReaderColorField from "./ReaderColorPicker";
import MobileNativeSelect from "../../components/MobileNativeSelect";
import { formatNumber } from "../../services/localization";
import React, { useLayoutEffect, useRef, useState } from "react";
import { Button, Select } from "../../components/ui";
import {
  contrastRatio,
  surfaceColors,
  surfaceStyle,
} from "../../core/readingSurface";
import "./readingSurface.css";
export default function ReadingSurfaceControls({
  settings,
  updateSettings,
  t,
  documentOverride,
  onOverrideChange,
  onSaveDefault,
  mobileNativeSelections = false,
}) {
  // Explicit opt-in on Settings only; existing Reader selections keep their context.
  const Selection = mobileNativeSelections ? MobileNativeSelect : Select;
  const selectionProps = mobileNativeSelections
    ? { closeLabel: t("close") }
    : {};
  const sample = useRef(null),
    [contrast, setContrast] = useState(21);
  useLayoutEffect(() => {
    const measure = () => {
      const style = getComputedStyle(sample.current);
      setContrast(contrastRatio(style.backgroundColor, style.color));
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, [settings]);
  const disabled = documentOverride === false;
  return (
    <fieldset className="surface-settings">
      <legend>{t("readingSurface")}</legend>
      {onOverrideChange && (
        <label className="prompter-check">
          <input
            type="checkbox"
            checked={documentOverride}
            onChange={(e) => onOverrideChange(e.target.checked)}
          />
          {t("surfaceDocumentOverride")}
        </label>
      )}
      <Selection
        {...selectionProps}
        label={t("readingSurface")}
        aria-label={t("readingSurface")}
        value={settings.readingSurface}
        disabled={disabled}
        onChange={(e) => updateSettings({ readingSurface: e.target.value })}
      >
        {Object.keys(surfaceColors).map((k) => (
          <option key={k} value={k}>
            {t("surface" + k)}
          </option>
        ))}
      </Selection>
      {settings.readingSurface === "custom" && (
        <ReaderColorField
          label={t("surfaceCustomColor")}
          t={t}
          value={settings.readingSurfaceColor}
          disabled={disabled}
          onChange={(color) => updateSettings({ readingSurfaceColor: color })}
        />
      )}
      <Selection
        {...selectionProps}
        label={t("readingTextMode")}
        aria-label={t("readingTextMode")}
        value={settings.readingTextMode}
        disabled={disabled}
        onChange={(e) => updateSettings({ readingTextMode: e.target.value })}
      >
        {["auto", "light", "dark", "custom"].map((k) => (
          <option key={k} value={k}>
            {t("surfaceText" + k)}
          </option>
        ))}
      </Selection>
      {settings.readingTextMode === "custom" && (
        <ReaderColorField
          label={t("surfaceCustomText")}
          t={t}
          value={settings.readingTextColor}
          disabled={disabled}
          onChange={(color) => updateSettings({ readingTextColor: color })}
        />
      )}
      <div
        className="surface-sample"
        ref={sample}
        style={surfaceStyle(settings)}
      >
        {t("surfacePreview")}
      </div>
      {contrast < 4.5 && (
        <div className="surface-contrast" role="status">
          <p>
            {t("surfaceLowContrast")} (
            {formatNumber(contrast, t, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })}
            :1)
          </p>
          <Button
            variant="text"
            disabled={disabled}
            onClick={() => updateSettings({ readingTextMode: "auto" })}
          >
            {t("surfaceUseAuto")}
          </Button>
        </div>
      )}
      <div className="surface-actions">
        <Button
          variant="text"
          disabled={disabled}
          onClick={() =>
            updateSettings({
              readingSurface: "original",
              readingTextMode: "auto",
            })
          }
        >
          {t("surfaceReset")}
        </Button>
        {onSaveDefault && (
          <Button variant="text" onClick={onSaveDefault}>
            {t("surfaceSaveDefault")}
          </Button>
        )}
      </div>
    </fieldset>
  );
}
