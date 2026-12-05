import ReaderRange from "./ReaderRange";
import React, { useId } from "react";
import { Check } from "lucide-react";
import { Select } from "../../components/ui";
function BlockPreview({ variant }) {
  return (
    <svg
      className="block-preview"
      viewBox="0 0 88 44"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      data-preview={variant}
    >
      {variant === "A" && (
        <>
          <rect
            x="19"
            y="2"
            width="50"
            height="40"
            rx="4"
            className="preview-outline"
          />
          <path d="M28 12h32M28 19h32M28 26h32M28 33h20" />
        </>
      )}
      {variant === "B" && (
        <>
          <rect
            x="7"
            y="1"
            width="74"
            height="18"
            rx="4"
            className="preview-outline"
          />
          <path d="M15 7h58M15 13h43M15 30h58M15 36h43" />
          <path d="M7 26v14M81 26v14" className="preview-outline" />
        </>
      )}
      {variant === "C" && (
        <>
          <path d="M22 7h52M14 14h60M14 21h60M14 28h60M14 35h36" />
          <path d="M5 7v28" className="preview-outline" />
        </>
      )}
      {variant === "D" && (
        <>
          <path d="M15 5h58M15 39h58" className="preview-outline" />
          <rect
            x="7"
            y="12"
            width="74"
            height="20"
            rx="4"
            className="preview-window"
          />
          <path d="M15 18h58M15 25h44" />
        </>
      )}
      {variant === "E" && (
        <>
          <rect
            x="3"
            y="13"
            width="23"
            height="18"
            rx="5"
            className="preview-outline"
          />
          <rect
            x="32"
            y="13"
            width="24"
            height="18"
            rx="5"
            className="preview-window"
          />
          <rect
            x="62"
            y="13"
            width="23"
            height="18"
            rx="5"
            className="preview-outline"
          />
          <path d="M9 22h11M38 22h12M68 22h11" />
        </>
      )}
    </svg>
  );
}
export default function BlockControls({ prefs, updateSettings, t }) {
  const v = prefs.blockVariant;
  const uid = useId();
  const check = (key) => (
    <label className="prompter-check">
      <input
        type="checkbox"
        checked={prefs[key]}
        onChange={(e) => updateSettings({ [key]: e.target.checked })}
      />
      {t(key)}
    </label>
  );
  const range = (key, min, max, step = 1) => (
    <label className="block-range">
      {t(key)} <output>{prefs[key]}</output>
      <ReaderRange
        type="range"
        aria-label={t(key)}
        min={min}
        max={max}
        step={step}
        value={prefs[key]}
        onChange={(e) => updateSettings({ [key]: +e.target.value })}
      />
    </label>
  );
  return (
    <fieldset className="block-settings">
      <legend>{t("blockReading")}</legend>
      <div
        className="block-variants"
        role="group"
        aria-label={t("blockVariant")}
      >
        {["A", "B", "C", "D", "E"].map((id) => (
          <button
            type="button"
            key={id}
            className={`block-variant variant-${id}`}
            aria-pressed={v === id}
            aria-labelledby={`${uid}-${id}-title`}
            aria-describedby={`${uid}-${id}-hint`}
            onClick={() => updateSettings({ blockVariant: id })}
          >
            <span className="block-card-top">
              <BlockPreview variant={id} />
              <span className="block-selected-mark" aria-hidden="true">
                <Check size={13} strokeWidth={2.5} />
              </span>
            </span>
            <strong id={`${uid}-${id}-title`}>{t("block" + id)}</strong>
            <small id={`${uid}-${id}-hint`}>{t("block" + id + "Hint")}</small>
          </button>
        ))}
      </div>
      <div
        className="block-variant-options"
        role="group"
        aria-label={t("block" + v)}
      >
        {v === "B" && (
          <>
            <Select
              label={t("blockLines")}
              value={
                [2, 4, 6, 8].includes(prefs.blockLines)
                  ? prefs.blockLines
                  : "custom"
              }
              onChange={(e) =>
                updateSettings({
                  blockLines: e.target.value === "custom" ? 5 : +e.target.value,
                })
              }
            >
              {[2, 4, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
              <option value="custom">{t("custom")}</option>
            </Select>
            {![2, 4, 6, 8].includes(prefs.blockLines) &&
              range("blockLines", 1, 30)}
          </>
        )}
        {["A", "B", "C"].includes(v) && (
          <>
            {check("blockSwipes")}
            {check("blockAuto")}
            {prefs.blockAuto && range("blockDelay", 0, 10, 0.1)}
          </>
        )}
        {["B", "D"].includes(v) && (
          <>
            {check("blockHidePrevious")}
            {check("blockHideFuture")}
          </>
        )}
        {v === "D" && range("blockWindowLines", 1, 30, 1)}
        {v === "E" && (
          <Select
            label={t("blockGroupSize")}
            value={prefs.blockGroupSize}
            onChange={(e) =>
              updateSettings({ blockGroupSize: +e.target.value })
            }
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        )}
      </div>
    </fieldset>
  );
}
